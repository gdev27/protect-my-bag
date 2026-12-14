import { NextRequest, NextResponse } from "next/server";
import { walletBalances } from "@/lib/coingecko";


export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address");
  if (!address || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
    return NextResponse.json({ error: "Invalid Solana address" }, { status: 400 });
  }
  try {
    const holdings = (await walletBalances(address))
      .filter((h) => h.valueUsd == null || h.valueUsd > 0.01)
      .sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));

    const totalUsd = holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
    return NextResponse.json({
      address,
      totalUsd,
      holdings,
      attribution: "Data provided by CoinGecko",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unavailable", holdings: [], totalUsd: null },
      { status: 502 },
    );
  }
}

