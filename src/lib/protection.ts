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

/** Nearest expiry at or after now + tenorDays (falls back to closest overall). */
export function pickExpiryUnix(expiries: number[], tenorDays: number, nowSec = Date.now() / 1000): number | null {
  if (expiries.length === 0) return null;
  const target = nowSec + tenorDays * 86400;
  const sorted = [...new Set(expiries)].sort((a, b) => a - b);
  const future = sorted.filter((e) => e >= nowSec + 3600);
  if (future.length === 0) return sorted[sorted.length - 1] ?? null;
  let best = future[0];
  let bestDist = Math.abs(best - target);
  for (const e of future) {
    const d = Math.abs(e - target);
    if (d < bestDist) {
      best = e;
      bestDist = d;
    }
  }
  return best;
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
