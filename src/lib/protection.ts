export type PutQuoteInput = {
  spot: number;
  strike: number;
  ask: number;
};

/** All-in worst-case loss fraction for long spot + long 1 put (per unit). */
export function allInWorstCaseLoss({ spot, strike, ask }: PutQuoteInput): number {
  if (!(spot > 0) || !(ask >= 0)) return Number.NaN;
  return (spot - strike + ask) / spot;
}

export type ListedPut = {
  instrumentName: string;
  strike: number;
  ask: number;
  bid: number | null;
  expiryUnix: number;
  index: number | null;
  minimumAmount?: number | null;
  amountStep?: number | null;
  greeks?: Record<string, string | undefined>;
};

export function pickPutForTargetLoss(
  puts: ListedPut[],
  spot: number,
  targetLossFraction: number,
): { put: ListedPut; allIn: number; distance: number } | null {
  if (!(spot > 0) || puts.length === 0) return null;
  let best: { put: ListedPut; allIn: number; distance: number } | null = null;
  for (const put of puts) {
    if (!(put.ask > 0) || !(put.strike > 0)) continue;
    const allIn = allInWorstCaseLoss({ spot, strike: put.strike, ask: put.ask });
    if (!Number.isFinite(allIn)) continue;
    const distance = Math.abs(allIn - targetLossFraction);
    if (!best || distance < best.distance) {
      best = { put, allIn, distance };
    }
  }
  return best;
}

/** Future expiries ranked by distance to now + tenorDays. Empty books stay in the list; callers skip them. */
export function rankExpiriesByTenor(
  expiries: number[],
  tenorDays: number,
  nowSec = Date.now() / 1000,
): number[] {
  if (expiries.length === 0) return [];
  const target = nowSec + tenorDays * 86400;
  const unique = [...new Set(expiries)].sort((a, b) => a - b);
  const future = unique.filter((expiry) => expiry >= nowSec + 3600);
  const pool = future.length > 0 ? future : unique;
  return [...pool].sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b);
}

/** Nearest expiry at or after now + tenorDays (falls back to closest overall). */
export function pickExpiryUnix(expiries: number[], tenorDays: number, nowSec = Date.now() / 1000): number | null {
  return rankExpiriesByTenor(expiries, tenorDays, nowSec)[0] ?? null;
}

/**
 * Worst close-to-close drawdown over any window of `tenorDays` in OHLC series.
 * Candles: [ts_ms, o, h, l, c]
 */
export function worstCloseToCloseDrawdown(ohlc: number[][], tenorDays: number): number | null {
  if (!ohlc?.length || !(tenorDays > 0)) return null;
  const closes = ohlc
    .map((c) => ({ t: c[0], close: c[4] }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.t - b.t);
  if (closes.length < 2) return null;
  const windowMs = tenorDays * 86400_000;
  let worst = 0;
  let found = false;
  for (let i = 0; i < closes.length; i++) {
    const start = closes[i];
    for (let j = i + 1; j < closes.length; j++) {
      if (closes[j].t - start.t > windowMs) break;
      const drop = (start.close - closes[j].close) / start.close;
      if (drop > worst) {
        worst = drop;
        found = true;
      }
    }
  }
  return found ? worst : null;
}

export function plainEnglishProtection(args: {
  asset: string;
  tenorDays: number;
  allInPct: number;
  premiumUsd: number;
  strikePctBelowSpot: number;
}): string {
  return `Worst case on this ${args.asset} stack over the next ${args.tenorDays} days is about ${args.allInPct.toFixed(1)}% including the $${args.premiumUsd.toFixed(2)} put, with no liquidation. The strike itself is ${args.strikePctBelowSpot.toFixed(1)}% below spot.`;
}

export type SizeProtectionInput = {
  spot: number;
  strike: number;
  ask: number;
  quantity: number;
  /** Derive minimum order size, in coins. Below this the quote is illustrative. */
  minimumAmount?: number | null;
};

/** Bag-sized put: 1 contract covers 1 coin. Premium is paid up front in quote currency. */
export type SizedProtection = {
  quantity: number;
  spotValue: number;
  premium: number;
  /** Coin value if price finishes at or below the strike. Premium is not subtracted. */
  floor: number;
  /** Loss versus today's coin value, including the premium. Positive means a loss. */
  worstLoss: number;
  worstLossPct: number;
  illustrative: boolean;
};

export function sizeProtection(input: SizeProtectionInput): SizedProtection | null {
  const { spot, strike, ask, quantity, minimumAmount } = input;
  if (!(spot > 0) || !(strike > 0) || !(ask >= 0) || !(quantity > 0)) return null;
  const allIn = allInWorstCaseLoss({ spot, strike, ask });
  if (!Number.isFinite(allIn)) return null;
  return {
    quantity,
    spotValue: quantity * spot,
    premium: quantity * ask,
    floor: quantity * strike,
    worstLoss: quantity * (spot - strike + ask),
    worstLossPct: allIn * 100,
    illustrative: minimumAmount != null && quantity < minimumAmount,
  };
}

export type ScenarioId = "crash" | "flat" | "up";

export type ProtectionScenario = {
  id: ScenarioId;
  price: number;
  unprotectedValue: number;
  protectedValue: number;
  unprotectedPnl: number;
  protectedPnl: number;
};

/**
 * Ending wealth versus today's coin value.
 * Protected wealth = coins marked at max(price, strike), minus the premium already paid.
 * Crash uses a price 25% under the strike so the floor is visible.
 */
export function protectionScenarios(input: {
  spot: number;
  strike: number;
  ask: number;
  quantity: number;
}): ProtectionScenario[] | null {
  const { spot, strike, ask, quantity } = input;
  if (!(spot > 0) || !(strike > 0) || !(ask >= 0) || !(quantity > 0)) return null;
  const spotValue = quantity * spot;
  const cases: { id: ScenarioId; price: number }[] = [
    { id: "crash", price: strike * 0.75 },
    { id: "flat", price: spot },
    { id: "up", price: spot * 1.25 },
  ];
  return cases.map(({ id, price }) => {
    const unprotectedValue = quantity * price;
    const protectedValue = quantity * Math.max(price, strike) - quantity * ask;
    return {
      id,
      price,
      unprotectedValue,
      protectedValue,
      unprotectedPnl: unprotectedValue - spotValue,
      protectedPnl: protectedValue - spotValue,
    };
  });
}

export type PayoffPoint = {
  price: number;
  unprotected: number;
  protected: number;
};

/** Price from 40% under spot (or through the strike) to 40% over spot. */
export function payoffPoints(input: {
  spot: number;
  strike: number;
  ask: number;
  quantity: number;
  points?: number;
}): PayoffPoint[] {
  const { spot, strike, ask, quantity, points = 41 } = input;
  if (!(spot > 0) || !(strike > 0) || !(ask >= 0) || !(quantity > 0) || points < 2) return [];
  const low = Math.min(spot * 0.6, strike * 0.85);
  const high = Math.max(spot * 1.4, strike * 1.05);
  const at = (price: number): PayoffPoint => ({
    price,
    unprotected: quantity * price,
    protected: quantity * Math.max(price, strike) - quantity * ask,
  });
  const sampled: PayoffPoint[] = [];
  for (let i = 0; i < points; i++) {
    sampled.push(at(low + ((high - low) * i) / (points - 1)));
  }
  if (strike > low && strike < high && !sampled.some((point) => point.price === strike)) {
    sampled.push(at(strike));
    sampled.sort((a, b) => a.price - b.price);
  }
  return sampled;
}

function money(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const OHLC_WINDOWS = [1, 7, 14, 30, 90, 180, 365];

/** CoinGecko only accepts a fixed set of OHLC day windows. */
export function ohlcHistoryDays(tenorDays: number): number {
  const wanted = Math.max(90, tenorDays * 4);
  return OHLC_WINDOWS.find((days) => days >= wanted) ?? 365;
}

/** Recent drawdown on this bag, next to the capped loss. */
export function historySentence(args: {
  tenorDays: number;
  windowDays: number;
  historicalWorstPct: number;
  historicalLossUsd: number;
  worstLossPct: number;
  worstLossUsd: number;
  premiumUsd: number;
}): string {
  const past = `The worst ${args.tenorDays}-day drop in the last ${args.windowDays} days was ${args.historicalWorstPct.toFixed(1)}% (−${money(args.historicalLossUsd)}) on this bag.`;
  if (args.historicalWorstPct < args.worstLossPct) {
    return `${past} That is smaller than the ${args.worstLossPct.toFixed(1)}% (−${money(args.worstLossUsd)}) this put can still lose. Relative to recent history, the put is expensive.`;
  }
  return `${past} This put limits a loss to ${args.worstLossPct.toFixed(1)}% (−${money(args.worstLossUsd)}). You pay the ${money(args.premiumUsd)} premium either way.`;
}

export function leadSentence(args: {
  premiumUsd: number;
  worstLossUsd: number;
  worstLossPct: number;
  historicalWorstPct: number | null;
}): string {
  const cost = `This costs ${money(args.premiumUsd)} and caps a loss near ${money(Math.abs(args.worstLossUsd))} (${args.worstLossPct.toFixed(1)}%).`;
  if (args.historicalWorstPct == null) return cost;
  const compare =
    args.historicalWorstPct < args.worstLossPct
      ? "That cap is looser than the worst recent drop."
      : "That cap is tighter than the worst recent drop.";
  return `${cost} ${compare}`;
}

export function unlistedSentence(args: {
  symbol: string;
  tenorDays: number;
  windowDays: number;
  worstPct: number | null;
  worstUsd: number | null;
}): string {
  if (args.worstPct == null) {
    return `No listed put for ${args.symbol}. Recent drop data is unavailable, so this is not a floor you can buy.`;
  }
  const dollars = args.worstUsd != null ? ` (−${money(args.worstUsd)})` : "";
  return `No listed put. The worst ${args.tenorDays}-day drop in the last ${args.windowDays} days was ${args.worstPct.toFixed(1)}%${dollars} on this ${args.symbol}. This is the worst recent drop, not a floor you can buy.`;
}

const WORMHOLE_ETH = "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs";
const PORTAL_WBTC = "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh";
const NATIVE_SOL = "So11111111111111111111111111111111111111112";
const SYSTEM_SOL = "11111111111111111111111111111111";

export function deriveCurrencyForHolding(symbol: string, mint: string | null): "SOL" | "ETH" | "BTC" | null {
  if (mint === WORMHOLE_ETH) return "ETH";
  if (mint === PORTAL_WBTC) return "BTC";
  if (mint === NATIVE_SOL || mint === SYSTEM_SOL) return "SOL";
  const upper = symbol.trim().toUpperCase();
  if (upper === "SOL" || upper === "WSOL") return "SOL";
  return null;
}

export function quoteMemo(input: {
  listed: boolean;
  asset: string;
  tenorDays: string;
  instrument?: string;
  allIn?: string;
  premium?: string;
  worstPct?: string;
}): string {
  if (!input.listed) {
    return [
      "ProtectMyBag quote RECORD (not a put purchase)",
      `asset=${input.asset}`,
      "instrument=no listed put",
      `worstDropPct=${input.worstPct ?? "n/a"}`,
      `tenorDays=${input.tenorDays}`,
      "This is the worst recent drop, not a floor you can buy.",
      "Data provided by CoinGecko",
    ].join(" | ");
  }
  return [
    "ProtectMyBag quote RECORD (not a put purchase)",
    `asset=${input.asset}`,
    `instrument=${input.instrument ?? "n/a"}`,
    `allInPct=${input.allIn ?? "n/a"}`,
    `premiumUsd=${input.premium ?? "n/a"}`,
    `tenorDays=${input.tenorDays}`,
    "spot+options data: CoinGecko + Derive",
  ].join(" | ");
}
