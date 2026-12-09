import { NextRequest, NextResponse } from "next/server";
import { coinOhlc, simplePrice } from "@/lib/coingecko";
import {
  expiryToYyyymmdd,
  getOptionTickers,
  listOptionInstruments,
  type DeriveTicker,
} from "@/lib/derive";
import {
  pickPutForTargetLoss,
  plainEnglishProtection,
  ohlcHistoryDays,
  rankExpiriesByTenor,
  worstCloseToCloseDrawdown,
  type ListedPut,
} from "@/lib/protection";

const CG_IDS: Record<string, string> = {
  SOL: "solana",
  ETH: "ethereum",
  BTC: "bitcoin",
};

function finiteOrNull(value: string | undefined): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function executablePuts(
  instruments: Awaited<ReturnType<typeof listOptionInstruments>>,
  tickers: Record<string, DeriveTicker>,
  expiryUnix: number,
): ListedPut[] {
  const puts: ListedPut[] = [];
  for (const instrument of instruments) {
    const details = instrument.option_details;
    if (!details || details.option_type !== "P" || details.expiry !== expiryUnix) continue;
    const ticker = tickers[instrument.instrument_name];
    if (!ticker) continue;
    const ask = ticker.a != null ? Number(ticker.a) : Number.NaN;
    if (!(ask > 0)) continue;
    puts.push({
      instrumentName: instrument.instrument_name,
      strike: Number(details.strike),
      ask,
      bid: ticker.b != null ? Number(ticker.b) : null,
      expiryUnix,
      index: ticker.I != null ? Number(ticker.I) : null,
      minimumAmount: finiteOrNull(instrument.minimum_amount),
      amountStep: finiteOrNull(instrument.amount_step),
      greeks: ticker.option_pricing
        ? {
            delta: ticker.option_pricing.d,
            theta: ticker.option_pricing.t,
            gamma: ticker.option_pricing.g,
            vega: ticker.option_pricing.v,
            iv: ticker.option_pricing.i,
          }
        : undefined,
    });
  }
  return puts;
}

export async function GET(req: NextRequest) {
  const currency = (req.nextUrl.searchParams.get("currency") ?? "SOL").toUpperCase();
  const targetLossPct = Number(req.nextUrl.searchParams.get("targetLossPct") ?? "10");
  const tenorDays = Number(req.nextUrl.searchParams.get("tenorDays") ?? "7");
  const cgId = CG_IDS[currency];
  if (!cgId) {
    return NextResponse.json({ error: "Unsupported currency" }, { status: 400 });
  }
  if (![5, 10, 15, 20].includes(targetLossPct) || ![7, 14, 30].includes(tenorDays)) {
    return NextResponse.json({ error: "Invalid slider inputs" }, { status: 400 });
  }

  try {
    const [prices, instruments] = await Promise.all([
      simplePrice([cgId], ["usd"]),
      listOptionInstruments(currency),
    ]);
    const spot = prices[cgId]?.usd;
    if (!(spot > 0)) {
      return NextResponse.json({ error: "Spot unavailable from CoinGecko" }, { status: 502 });
    }

    const ranked = rankExpiriesByTenor(
      instruments
        .map((instrument) => instrument.option_details?.expiry)
        .filter((expiry): expiry is number => typeof expiry === "number"),
      tenorDays,
    );
    if (ranked.length === 0) {
      return NextResponse.json({ error: "No Derive expiries available" }, { status: 502 });
    }

    let expiryUnix: number | null = null;
    let yyyymmdd = 0;
    let puts: ListedPut[] = [];
    for (const candidate of ranked.slice(0, 8)) {
      const date = expiryToYyyymmdd(candidate);
      const tickers = await getOptionTickers(currency, date);
      const nextPuts = executablePuts(instruments, tickers, candidate);
      if (nextPuts.length === 0) continue;
      expiryUnix = candidate;
      yyyymmdd = date;
      puts = nextPuts;
      break;
    }

    const picked = expiryUnix != null ? pickPutForTargetLoss(puts, spot, targetLossPct / 100) : null;
    if (!picked || expiryUnix == null) {
      return NextResponse.json(
        {
          error: "No executable puts for this expiry",
          spot,
          expiryUnix,
          putCount: puts.length,
        },
        { status: 502 },
      );
    }

    const historyWindowDays = ohlcHistoryDays(tenorDays);
    let histDrawdown: number | null = null;
    try {
      const ohlc = await coinOhlc(cgId, historyWindowDays);
      histDrawdown = worstCloseToCloseDrawdown(ohlc, tenorDays);
    } catch {
      histDrawdown = null;
    }

    const strikePctBelowSpot = ((spot - picked.put.strike) / spot) * 100;
    const sentence = plainEnglishProtection({
      asset: currency,
      tenorDays,
      allInPct: picked.allIn * 100,
      premiumUsd: picked.put.ask,
      strikePctBelowSpot,
    });

    return NextResponse.json({
      currency,
      spot,
      deriveIndex: picked.put.index,
      targetLossPct,
      tenorDays,
      expiryUnix,
      expiryYyyymmdd: yyyymmdd,
      instrumentName: picked.put.instrumentName,
      strike: picked.put.strike,
      ask: picked.put.ask,
      bid: picked.put.bid,
      allInWorstCasePct: picked.allIn * 100,
      targetGapPct: picked.allIn * 100 - targetLossPct,
      minimumAmount: picked.put.minimumAmount ?? null,
      amountStep: picked.put.amountStep ?? null,
      strikePctBelowSpot,
      historicalWorstDrawdownPct: histDrawdown != null ? histDrawdown * 100 : null,
      historyWindowDays,
      sentence,
      greeks: picked.put.greeks ?? null,
      deriveUrl: `https://app.derive.xyz/trade/options?symbol=${encodeURIComponent(currency)}`,
      attribution: "Data provided by CoinGecko",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unavailable" },
      { status: 502 },
    );
  }
}
