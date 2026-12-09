import { NextResponse } from "next/server";
import { currenciesWithLiveOptions } from "@/lib/derive";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CANDIDATES = ["SOL", "ETH", "BTC"];

export async function GET() {
  try {
    const live = await currenciesWithLiveOptions(CANDIDATES);
    return NextResponse.json({ currencies: live });
  } catch (e) {
    return NextResponse.json(
      { currencies: [], error: e instanceof Error ? e.message : "unavailable" },
      { status: 200 },
    );
  }
}
