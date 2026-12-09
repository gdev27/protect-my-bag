"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useCallback, useEffect, useMemo, useState } from "react";

type Holding = {
  symbol: string;
  amount: number | null;
  valueUsd: number | null;
  priceUsd: number | null;
};

type Quote = {
  currency: string;
  spot: number;
  deriveIndex: number | null;
  targetLossPct: number;
  tenorDays: number;
  instrumentName: string;
  strike: number;
  ask: number;
  allInWorstCasePct: number;
  strikePctBelowSpot: number;
  historicalWorstDrawdownPct: number | null;
  sentence: string;
  greeks: Record<string, string | undefined> | null;
  deriveUrl: string;
  error?: string;
};

const LOSS_OPTIONS = [5, 10, 15, 20];
const TENOR_OPTIONS = [7, 14, 30];

export function ProtectApp() {
  const { publicKey } = useWallet();
  const [currencies, setCurrencies] = useState<string[]>(["SOL"]);
  const [currency, setCurrency] = useState("SOL");
  const [targetLossPct, setTargetLossPct] = useState(10);
  const [tenorDays, setTenorDays] = useState(7);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [totalUsd, setTotalUsd] = useState<number | null>(null);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [proView, setProView] = useState(false);

  useEffect(() => {
    fetch("/api/assets")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.currencies) && d.currencies.length) {
          setCurrencies(d.currencies);
          setCurrency(d.currencies[0]);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!publicKey) {
      setHoldings([]);
      setTotalUsd(null);
      setPortfolioError(null);
      return;
    }
    const addr = publicKey.toBase58();
    fetch(`/api/portfolio?address=${encodeURIComponent(addr)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Portfolio unavailable");
        setHoldings(d.holdings ?? []);
        setTotalUsd(d.totalUsd ?? null);
        setPortfolioError(null);
      })
      .catch((e: Error) => {
        setHoldings([]);
        setTotalUsd(null);
        setPortfolioError(e.message);
      });
  }, [publicKey]);

  const loadQuote = useCallback(async () => {
    setLoadingQuote(true);
    setQuoteError(null);
    try {
      const res = await fetch(
        `/api/protect/quote?currency=${currency}&targetLossPct=${targetLossPct}&tenorDays=${tenorDays}`,
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Quote unavailable");
      setQuote(data);
    } catch (e) {
      setQuote(null);
      setQuoteError(e instanceof Error ? e.message : "Quote unavailable");
    } finally {
      setLoadingQuote(false);
    }
  }, [currency, targetLossPct, tenorDays]);

  useEffect(() => {
    void loadQuote();
  }, [loadQuote]);

  const blinkHref = useMemo(() => {
    if (!quote) return null;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const q = new URLSearchParams({
      currency: quote.currency,
      targetLossPct: String(quote.targetLossPct),
      tenorDays: String(quote.tenorDays),
      instrument: quote.instrumentName,
      allIn: quote.allInWorstCasePct.toFixed(2),
      premium: quote.ask.toFixed(2),
    });
    return `${origin}/api/actions/protect?${q.toString()}`;
  }, [quote]);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-400">
            Consumer · Solana
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Protect My Bag
          </h1>
          <p className="mt-2 max-w-xl text-sm text-zinc-400">
            Cap downside on SOL, ETH, or BTC with live Derive puts — no Greeks
            required. Portfolio values and spot come from CoinGecko.
          </p>
        </div>
        <WalletMultiButton />
      </header>

      <section className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <h2 className="text-sm font-medium text-zinc-300">Wallet scan</h2>
          {!publicKey && (
            <p className="mt-3 text-sm text-zinc-500">
              Connect Phantom or Solflare to value your Solana holdings.
            </p>
          )}
          {portfolioError && (
            <p className="mt-3 text-sm text-amber-400">{portfolioError}</p>
          )}
          {publicKey && totalUsd != null && (
            <p className="mt-3 text-2xl font-semibold text-white">
              ${totalUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </p>
          )}
          <ul className="mt-4 space-y-2">
            {holdings.slice(0, 8).map((h) => (
              <li
                key={`${h.symbol}-${h.amount}`}
                className="flex items-center justify-between rounded-lg bg-zinc-950/70 px-3 py-2 text-sm"
              >
                <span className="font-medium text-zinc-200">{h.symbol}</span>
                <span className="text-zinc-400">
                  {h.amount?.toLocaleString(undefined, { maximumFractionDigits: 4 })} · $
                  {(h.valueUsd ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-zinc-300">Protection slider</h2>
            <label className="flex items-center gap-2 text-xs text-zinc-400">
              <input
                type="checkbox"
                checked={proView}
                onChange={(e) => setProView(e.target.checked)}
              />
              Pro view
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {currencies.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={`rounded-full px-3 py-1 text-sm ${
                  currency === c
                    ? "bg-emerald-500 text-black"
                    : "bg-zinc-800 text-zinc-300"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          <div className="mt-5">
            <p className="text-xs uppercase tracking-wide text-zinc-500">
              Cap max loss near
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {LOSS_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTargetLossPct(n)}
                  className={`rounded-lg px-3 py-2 text-sm ${
                    targetLossPct === n
                      ? "bg-white text-black"
                      : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {n}%
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5">
            <p className="text-xs uppercase tracking-wide text-zinc-500">For the next</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {TENOR_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTenorDays(n)}
                  className={`rounded-lg px-3 py-2 text-sm ${
                    tenorDays === n
                      ? "bg-white text-black"
                      : "bg-zinc-800 text-zinc-300"
                  }`}
                >
                  {n} days
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadQuote()}
            className="mt-5 w-full rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-black hover:bg-emerald-400"
          >
            {loadingQuote ? "Fetching live quote…" : "Refresh live quote"}
          </button>
        </div>
      </section>

      <section className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-zinc-900 p-6">
        {quoteError && <p className="text-sm text-amber-300">{quoteError}</p>}
        {quote && !quoteError && (
          <>
            <p className="text-lg leading-relaxed text-zinc-100 sm:text-xl">
              {quote.sentence}
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <Stat label="CoinGecko spot" value={`$${quote.spot.toFixed(2)}`} />
              <Stat
                label="All-in worst case"
                value={`${quote.allInWorstCasePct.toFixed(2)}%`}
              />
              <Stat label="Put ask (premium)" value={`$${quote.ask.toFixed(2)}`} />
              <Stat label="Strike" value={`$${quote.strike.toFixed(2)}`} />
              <Stat
                label="Hist. worst drawdown"
                value={
                  quote.historicalWorstDrawdownPct != null
                    ? `${quote.historicalWorstDrawdownPct.toFixed(1)}%`
                    : "unavailable"
                }
              />
              <Stat label="Instrument" value={quote.instrumentName} />
            </div>

            {proView && quote.greeks && (
              <div className="mt-4 rounded-xl border border-zinc-700 bg-zinc-950/50 p-4 text-xs text-zinc-400">
                <p className="mb-2 font-medium text-zinc-300">Derive greeks (Pro)</p>
                <pre className="overflow-x-auto">
                  {JSON.stringify(quote.greeks, null, 2)}
                </pre>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a
                href={quote.deriveUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl bg-white px-4 py-3 text-center text-sm font-semibold text-black"
              >
                Open Derive to trade the put
              </a>
              {blinkHref && (
                <a
                  href={blinkHref}
                  className="rounded-xl border border-zinc-600 px-4 py-3 text-center text-sm text-zinc-200"
                >
                  Solana Blink — record quote (memo)
                </a>
              )}
            </div>
            <p className="mt-3 text-xs text-zinc-500">
              The Blink signs a Solana memo that records this quote. It does not
              purchase the Derive put (Derive is not on Solana).
            </p>
          </>
        )}
      </section>

      <footer className="border-t border-zinc-800 pt-4 text-center text-xs text-zinc-500">
        Data provided by CoinGecko · Options quotes from Derive · Solana wallet via
        Phantom/Solflare
      </footer>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-zinc-950/60 px-3 py-3">
      <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 truncate text-sm font-medium text-zinc-100">{value}</p>
    </div>
  );
}
