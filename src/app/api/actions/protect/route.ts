import {
  Connection,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { NextRequest } from "next/server";
import { ACTIONS_CORS_HEADERS, actionsOptions } from "@/lib/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEMO_PROGRAM_ID = new PublicKey(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
);

function hostFrom(req: NextRequest) {
  const proto = req.headers.get("x-forwarded-proto") ?? "http";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return `${proto}://${host}`;
}

export function OPTIONS() {
  return actionsOptions();
}

export async function GET(req: NextRequest) {
  const base = hostFrom(req);
  const currency = req.nextUrl.searchParams.get("currency") ?? "SOL";
  const targetLossPct = req.nextUrl.searchParams.get("targetLossPct") ?? "10";
  const tenorDays = req.nextUrl.searchParams.get("tenorDays") ?? "7";
  const instrument = req.nextUrl.searchParams.get("instrument") ?? "";
  const allIn = req.nextUrl.searchParams.get("allIn") ?? "";
  const premium = req.nextUrl.searchParams.get("premium") ?? "";

  return Response.json(
    {
      type: "action",
      icon: `${base}/og-protect.svg`,
      title: "Protect My Bag — quote record",
      description:
        `Record a CoinGecko+Derive downside quote for ${currency}. ` +
        `This Solana memo does NOT buy the Derive put — it only stores the quote onchain. ` +
        `Open Derive separately to trade options.`,
      label: "Record quote on Solana",
      links: {
        actions: [
          {
            type: "external-link",
            label: "Open Derive options",
            href: `https://app.derive.xyz/options?currency=${encodeURIComponent(currency)}`,
          },
          {
            type: "transaction",
            label: "Sign quote memo",
            href: `${base}/api/actions/protect?currency=${encodeURIComponent(currency)}&targetLossPct=${encodeURIComponent(targetLossPct)}&tenorDays=${encodeURIComponent(tenorDays)}&instrument=${encodeURIComponent(instrument)}&allIn=${encodeURIComponent(allIn)}&premium=${encodeURIComponent(premium)}`,
          },
        ],
      },
    },
    { headers: ACTIONS_CORS_HEADERS },
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { account?: string };
    if (!body.account) {
      return Response.json(
        { message: "Missing account" },
        { status: 400, headers: ACTIONS_CORS_HEADERS },
      );
    }
    const account = new PublicKey(body.account);
    const currency = req.nextUrl.searchParams.get("currency") ?? "SOL";
    const instrument = req.nextUrl.searchParams.get("instrument") ?? "n/a";
    const allIn = req.nextUrl.searchParams.get("allIn") ?? "n/a";
    const premium = req.nextUrl.searchParams.get("premium") ?? "n/a";
    const tenorDays = req.nextUrl.searchParams.get("tenorDays") ?? "n/a";

    const memo = [
      "ProtectMyBag quote RECORD (not a put purchase)",
      `asset=${currency}`,
      `instrument=${instrument}`,
      `allInPct=${allIn}`,
      `premiumUsd=${premium}`,
      `tenorDays=${tenorDays}`,
      "spot+options data: CoinGecko + Derive",
    ].join(" | ");

    const rpc =
      process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
    const connection = new Connection(rpc, "confirmed");
    const { blockhash } = await connection.getLatestBlockhash();

    const ix = new TransactionInstruction({
      keys: [{ pubkey: account, isSigner: true, isWritable: false }],
      programId: MEMO_PROGRAM_ID,
      data: Buffer.from(memo, "utf8"),
    });
    const tx = new Transaction().add(ix);
    tx.feePayer = account;
    tx.recentBlockhash = blockhash;

    const serialized = tx
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64");

    return Response.json(
      {
        type: "transaction",
        transaction: serialized,
        message:
          "Signs a Solana memo that records your protection quote. It does not buy the Derive put.",
      },
      { headers: ACTIONS_CORS_HEADERS },
    );
  } catch (e) {
    return Response.json(
      { message: e instanceof Error ? e.message : "Failed to build memo" },
      { status: 500, headers: ACTIONS_CORS_HEADERS },
    );
  }
}
