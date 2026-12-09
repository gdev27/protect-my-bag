import { NextRequest, NextResponse } from "next/server";
import { coinOhlc, simplePrice } from "@/lib/coingecko";
import {
  expiryToYyyymmdd,
  getOptionTickers,
  listOptionInstruments,
} from "@/lib/derive";
import {
  pickExpiryUnix,
  pickPutForTargetLoss,
  plainEnglishProtection,
  worstCloseToCloseDrawdown,
  type ListedPut,
} from "@/lib/protection";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CG_IDS: Record<string, string> = {
  SOL: "solana",
  ETH: "ethereum",
  BTC: "bitcoin",
};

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

    const expiries = instruments
      .map((i) => i.option_details?.expiry)
      .filter((e): e is number => typeof e === "number");
    const expiryUnix = pickExpiryUnix(expiries, tenorDays);
    if (!expiryUnix) {
      return NextResponse.json({ error: "No Derive expiries available" }, { status: 502 });
    }
    const yyyymmdd = expiryToYyyymmdd(expiryUnix);
    const tickers = await getOptionTickers(currency, yyyymmdd);

    const puts: ListedPut[] = [];
    for (const inst of instruments) {
      const od = inst.option_details;
      if (!od || od.option_type !== "P" || od.expiry !== expiryUnix) continue;
      const t = tickers[inst.instrument_name];
      if (!t) continue;
      const ask = t.a != null ? Number(t.a) : NaN;
      if (!(ask > 0)) continue;
      puts.push({
        instrumentName: inst.instrument_name,
        strike: Number(od.strike),
        ask,
        bid: t.b != null ? Number(t.b) : null,
        expiryUnix,
        index: t.I != null ? Number(t.I) : null,
        greeks: t.option_pricing
          ? {
              delta: t.option_pricing.d,
              theta: t.option_pricing.t,
              gamma: t.option_pricing.g,
              vega: t.option_pricing.v,
              iv: t.option_pricing.i,
            }
          : undefined,
      });
    }

    const picked = pickPutForTargetLoss(puts, spot, targetLossPct / 100);
    if (!picked) {
      return NextResponse.json({
        error: "No executable puts for this expiry",
        spot,
        expiryUnix,
        putCount: puts.length,
      }, { status: 502 });
    }

    let histDrawdown: number | null = null;
    try {
      const ohlcDays = Math.max(90, tenorDays * 4);
      const ohlc = await coinOhlc(cgId, ohlcDays);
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
      strikePctBelowSpot,
      historicalWorstDrawdownPct: histDrawdown != null ? histDrawdown * 100 : null,
      sentence,
      greeks: picked.put.greeks ?? null,
      deriveUrl: `https://app.derive.xyz/options?currency=${currency}`,
      attribution: "Data provided by CoinGecko",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unavailable" },
      { status: 502 },
    );
  }
}
