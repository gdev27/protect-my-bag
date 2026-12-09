import { NextRequest, NextResponse } from "next/server";
import { tokenOhlcv, tokenPriceUsd } from "@/lib/coingecko";
import { ohlcHistoryDays, unlistedSentence, worstCloseToCloseDrawdown } from "@/lib/protection";

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(req: NextRequest) {
  const mint = req.nextUrl.searchParams.get("mint") ?? "";
  const symbol = (req.nextUrl.searchParams.get("symbol") ?? "Token").slice(0, 16);
  const tenorDays = Number(req.nextUrl.searchParams.get("tenorDays") ?? "7");
  const hinted = Number(req.nextUrl.searchParams.get("priceUsd") ?? "");
  if (!MINT.test(mint)) return NextResponse.json({ error: "Invalid Solana mint" }, { status: 400 });
  if (![7, 14, 30].includes(tenorDays)) return NextResponse.json({ error: "Invalid tenor" }, { status: 400 });

  const historyWindowDays = ohlcHistoryDays(tenorDays);
  let spot = Number.isFinite(hinted) && hinted > 0 ? hinted : null;
  let hist: number | null = null;
  let error: string | null = null;
  try {
    if (spot == null) spot = await tokenPriceUsd(mint);
    const ohlc = await tokenOhlcv(mint, historyWindowDays);
    hist = worstCloseToCloseDrawdown(ohlc, tenorDays);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : "History unavailable";
  }

  const worstPct = hist != null ? hist * 100 : null;
  const worstUsd = worstPct != null && spot != null ? spot * (worstPct / 100) : null;
  return NextResponse.json({
    listed: false,
    mint,
    symbol,
    spot,
    tenorDays,
    historicalWorstDrawdownPct: worstPct,
    historyWindowDays,
    worstUsd,
    sentence: unlistedSentence({
      symbol,
      tenorDays,
      windowDays: historyWindowDays,
      worstPct,
      worstUsd: null,
    }),
    error,
    attribution: "Data provided by CoinGecko",
  });
}
