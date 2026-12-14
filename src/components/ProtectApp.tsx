"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PayoffChart } from "@/components/PayoffChart";
import {
  historySentence,
  leadSentence,
  deriveCurrencyForHolding,
  payoffPoints,
  protectionScenarios,
  quoteMemo,
  sizeProtection,
  unlistedSentence,
  type ScenarioId,
} from "@/lib/protection";

type Holding = {
  symbol: string;
  tokenAddress: string | null;
  amount: number | null;
  valueUsd: number | null;
  priceUsd: number | null;
};

type HistoryPick = {
  mint: string;
  symbol: string;
  amount: number | null;
  priceUsd: number | null;
};

type HistoryQuote = {
  listed: false;
  symbol: string;
  spot: number | null;
  tenorDays: number;
  historicalWorstDrawdownPct: number | null;
  historyWindowDays: number;
  worstUsd: number | null;
  sentence: string;
  error: string | null;
};

type Quote = {
  currency: string;
  spot: number;
  targetLossPct: number;
  tenorDays: number;
  expiryUnix: number;
  instrumentName: string;
  strike: number;
  ask: number;
  allInWorstCasePct: number;
  targetGapPct: number;
  minimumAmount: number | null;
  amountStep: number | null;
  strikePctBelowSpot: number;
  historicalWorstDrawdownPct: number | null;
  historyWindowDays: number;
  greeks: Record<string, string | number | undefined> | null;
  deriveUrl: string;
};

const LOSS_OPTIONS = [5, 10, 15, 20];
const TENOR_OPTIONS = [7, 14, 30];
const GREEK_LABELS: Record<string, string> = {
  delta: "Delta",
  gamma: "Gamma",
  theta: "Theta",
  vega: "Vega",
  iv: "Implied vol",
};
const SCENARIO_LABELS: Record<ScenarioId, string> = {
  crash: "If price falls through the strike",
  flat: "If price is unchanged",
  up: "If price rises 25%",
};

export function ProtectApp() {
  const { publicKey } = useWallet();
  const requestId = useRef(0);
  const [currencies, setCurrencies] = useState<string[]>(["SOL"]);
  const [currency, setCurrency] = useState("SOL");
  const [amountText, setAmountText] = useState("1");
  const [targetLossPct, setTargetLossPct] = useState(10);
  const [tenorDays, setTenorDays] = useState(7);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [portfolioError, setPortfolioError] = useState<string | null>(null);
  const [portfolioLoading, setPortfolioLoading] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quotedAt, setQuotedAt] = useState<Date | null>(null);
  const [showMath, setShowMath] = useState(false);
  const [historyPick, setHistoryPick] = useState<HistoryPick | null>(null);
  const [historyQuote, setHistoryQuote] = useState<HistoryQuote | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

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
      setPortfolioError(null);
      setPortfolioLoading(false);
      return;
    }
    const addr = publicKey.toBase58();
    setPortfolioLoading(true);
    fetch(`/api/portfolio?address=${encodeURIComponent(addr)}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Portfolio unavailable");
        setHoldings(d.holdings ?? []);
        setPortfolioError(null);
      })
      .catch((e: Error) => {
        setHoldings([]);
        setPortfolioError(e.message);
      })
      .finally(() => setPortfolioLoading(false));
  }, [publicKey]);

  const loadQuote = useCallback(async () => {
    const id = ++requestId.current;
    setLoadingQuote(true);
    setQuoteError(null);
    try {
      const res = await fetch(
        `/api/protect/quote?currency=${currency}&targetLossPct=${targetLossPct}&tenorDays=${tenorDays}`,
      );
      const data = await res.json();
      if (id !== requestId.current) return;
      if (!res.ok) throw new Error(data.error ?? "Quote unavailable");
      setQuote(data);
      setQuotedAt(new Date());
    } catch (e) {
      if (id !== requestId.current) return;
      setQuote(null);
      setQuotedAt(null);
      setQuoteError(e instanceof Error ? e.message : "Quote unavailable");
    } finally {
      if (id === requestId.current) setLoadingQuote(false);
    }
  }, [currency, targetLossPct, tenorDays]);

  useEffect(() => {
    void loadQuote();
  }, [loadQuote]);

  useEffect(() => {
    if (!historyPick) {
      setHistoryQuote(null);
      setHistoryError(null);
      return;
    }
    const controller = new AbortController();
    const pick = historyPick;
    setHistoryLoading(true);
    setHistoryError(null);
    const params = new URLSearchParams({
      mint: pick.mint,
      symbol: pick.symbol,
      tenorDays: String(tenorDays),
    });
    if (pick.priceUsd != null) params.set("priceUsd", String(pick.priceUsd));
    fetch(`/api/protect/history?${params.toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const data = (await response.json()) as HistoryQuote & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "History unavailable");
        setHistoryQuote(data);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setHistoryQuote(null);
        setHistoryError(error instanceof Error ? error.message : "History unavailable");
      })
      .finally(() => {
        if (!controller.signal.aborted) setHistoryLoading(false);
      });
    return () => controller.abort();
  }, [historyPick, tenorDays]);

  const quantity = parseAmount(amountText);
  const activeQuote =
    quote &&
    quote.currency === currency &&
    quote.targetLossPct === targetLossPct &&
    quote.tenorDays === tenorDays
      ? quote
      : null;

  const sized =
    activeQuote && quantity != null
      ? sizeProtection({
          spot: activeQuote.spot,
          strike: activeQuote.strike,
          ask: activeQuote.ask,
          quantity,
          minimumAmount: activeQuote.minimumAmount,
        })
      : null;

  const scenarios =
    activeQuote && sized
      ? protectionScenarios({
          spot: activeQuote.spot,
          strike: activeQuote.strike,
          ask: activeQuote.ask,
          quantity: sized.quantity,
        })
      : null;

  const points =
    activeQuote && sized
      ? payoffPoints({
          spot: activeQuote.spot,
          strike: activeQuote.strike,
          ask: activeQuote.ask,
          quantity: sized.quantity,
        })
      : [];

  const walletQty = useMemo(
    () => balanceFor(holdings, currency),
    [holdings, currency],
  );

  const blinkHref = useMemo(() => {
    if (!activeQuote) return null;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const q = new URLSearchParams({
      currency: activeQuote.currency,
      targetLossPct: String(activeQuote.targetLossPct),
      tenorDays: String(activeQuote.tenorDays),
      instrument: activeQuote.instrumentName,
      allIn: activeQuote.allInWorstCasePct.toFixed(2),
      premium: activeQuote.ask.toFixed(2),
    });
    return `${origin}/api/actions/protect?${q.toString()}`;
  }, [activeQuote]);

  const greekRows = activeQuote?.greeks
    ? Object.entries(activeQuote.greeks).filter(([, value]) => value != null && value !== "")
    : [];

  const history =
    activeQuote && sized && activeQuote.historicalWorstDrawdownPct != null && sized.worstLoss >= 0
      ? historySentence({
          tenorDays: activeQuote.tenorDays,
          windowDays: activeQuote.historyWindowDays,
          historicalWorstPct: activeQuote.historicalWorstDrawdownPct,
          historicalLossUsd: sized.spotValue * (activeQuote.historicalWorstDrawdownPct / 100),
          worstLossPct: sized.worstLossPct,
          worstLossUsd: sized.worstLoss,
          premiumUsd: sized.premium,
        })
      : null;

  const amountUnit = historyPick?.symbol ?? currency;
  const amountSpot = historyPick ? (historyQuote?.spot ?? historyPick.priceUsd) : (activeQuote?.spot ?? null);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-5 py-8 sm:px-8 sm:py-12">
      <header className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-xl">
          <h1 className="figure text-[2.35rem] leading-none tracking-tight text-[var(--ink)]">
            Protect My Bag
          </h1>
          <p className="mt-3 max-w-md text-[15px] leading-6 text-[var(--muted)]">
            Set a floor under SOL, ETH, or BTC. You see the cost before you trade.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void loadQuote()}
            disabled={loadingQuote}
            className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-white disabled:opacity-50"
          >
            Refresh
          </button>
          <WalletMultiButton />
        </div>
      </header>

      <div className="mt-10 grid items-start gap-10 min-[720px]:grid-cols-[220px_minmax(0,1fr)] min-[720px]:gap-8 lg:mt-14 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-14">
        <section className="flex flex-col gap-8">
          <Field label="Asset">
            <div className="flex flex-wrap gap-2">
              {currencies.map((item) => (
                <Choice
                  key={item}
                  selected={currency === item && historyPick == null}
                  onClick={() => {
                    setHistoryPick(null);
                    setPreviewOpen(false);
                    setCurrency(item);
                  }}
                >
                  {item}
                </Choice>
              ))}
            </div>
          </Field>

          {publicKey ? (
            <Field label="Your bag">
              {portfolioLoading ? <p className="text-sm text-[var(--muted)]">Checking wallet…</p> : null}
              {!portfolioLoading && holdings.length === 0 ? (
                <p className="text-sm leading-6 text-[var(--muted)]">
                  No tokens above a cent. Type an amount, or connect a wallet that holds one.
                </p>
              ) : null}
              <ul className="flex flex-col gap-2">
                {holdings.map((holding) => {
                  const key = holding.tokenAddress ?? holding.symbol;
                  const mapped = deriveCurrencyForHolding(holding.symbol, holding.tokenAddress);
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewOpen(false);
                          if (holding.amount != null && holding.amount > 0) {
                            setAmountText(formatAmountInput(holding.amount));
                          }
                          if (mapped) {
                            setHistoryPick(null);
                            setCurrency(mapped);
                            return;
                          }
                          if (!holding.tokenAddress) return;
                          setHistoryPick({
                            mint: holding.tokenAddress,
                            symbol: holding.symbol,
                            amount: holding.amount,
                            priceUsd: holding.priceUsd,
                          });
                        }}
                        className="flex min-h-11 w-full items-baseline justify-between gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-left"
                      >
                        <span className="text-sm font-medium">
                          {holding.symbol}
                          {mapped ? "" : " · no listed put"}
                        </span>
                        <span className="num text-sm text-[var(--muted)]">
                          {holding.amount != null ? formatQty(holding.amount) : "—"}
                          {holding.valueUsd != null ? ` · ${money(holding.valueUsd)}` : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-[var(--muted)]">Data provided by CoinGecko</p>
            </Field>
          ) : null}

          <Field label="Amount">
            <div className="flex items-center rounded-lg border border-[var(--line)] bg-[var(--surface)]">
              <input
                inputMode="decimal"
                autoComplete="off"
                aria-label={`Amount of ${amountUnit}`}
                value={amountText}
                placeholder="0"
                onChange={(event) => setAmountText(event.target.value)}
                className="num w-full bg-transparent px-3 py-2.5 text-lg outline-none"
              />
              <span className="pr-3 text-sm text-[var(--muted)]">{amountUnit}</span>
            </div>
            {quantity != null && amountSpot != null ? (
              <p className="mt-2 text-sm text-[var(--muted)]">{money(quantity * amountSpot)} today</p>
            ) : quantity == null ? (
              <p className="mt-2 text-sm text-[var(--loss)]">Enter an amount greater than zero.</p>
            ) : null}
            {walletQty != null && historyPick == null && (
              <button
                type="button"
                onClick={() => setAmountText(formatAmountInput(walletQty))}
                className="mt-2 text-left text-sm font-medium text-[var(--protected)] underline-offset-4 hover:underline"
              >
                Use my balance · {formatQty(walletQty)} {currency}
              </button>
            )}
            <WalletNote
              connected={publicKey != null}
              currency={currency}
              loading={portfolioLoading}
              error={portfolioError ? readableError(portfolioError) : null}
              balance={walletQty}
            />
          </Field>

          <Field label="Cap a loss near">
            <div className="flex flex-wrap gap-2">
              {LOSS_OPTIONS.map((n) => (
                <Choice key={n} selected={targetLossPct === n} onClick={() => setTargetLossPct(n)}>
                  {n}%
                </Choice>
              ))}
            </div>
          </Field>

          <Field label="Over the next">
            <div className="flex flex-wrap gap-2">
              {TENOR_OPTIONS.map((n) => (
                <Choice key={n} selected={tenorDays === n} onClick={() => setTenorDays(n)}>
                  {n} days
                </Choice>
              ))}
            </div>
          </Field>

          <p className="text-xs leading-5 text-[var(--muted)]">
            Pick the loss you can live with. The quote uses the closest listed put and prices it
            for this amount.
          </p>
        </section>

        <section className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-5 py-6 sm:px-8 sm:py-8">
          {historyPick ? (
            <HistoryAnswer
              pick={historyPick}
              quote={historyQuote}
              loading={historyLoading}
              error={historyError}
              tenorDays={tenorDays}
              quantity={quantity}
              previewOpen={previewOpen}
              onTogglePreview={() => setPreviewOpen((open) => !open)}
            />
          ) : activeQuote ? (
            <QuoteAnswer
              quote={activeQuote}
              sized={sized}
              scenarios={scenarios}
              points={points}
              history={history}
              loading={loadingQuote}
              quotedAt={quotedAt}
              showMath={showMath}
              onToggleMath={() => setShowMath((open) => !open)}
              greekRows={greekRows}
              blinkHref={blinkHref}
              quantity={quantity}
              previewOpen={previewOpen}
              onTogglePreview={() => setPreviewOpen((open) => !open)}
            />
          ) : quoteError ? (
            <div className="flex min-h-64 flex-col justify-center">
              <h2 className="figure text-3xl tracking-tight">Quote unavailable</h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-[var(--muted)]">
                {readableError(quoteError)}
              </p>
              <button
                type="button"
                onClick={() => void loadQuote()}
                className="mt-6 w-fit rounded-lg bg-[var(--ink)] px-4 py-2.5 text-sm font-semibold text-[var(--paper)]"
              >
                Try again
              </button>
            </div>
          ) : (
            <QuoteSkeleton />
          )}
        </section>
      </div>

      <footer className="mt-12 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]">
        Data provided by CoinGecko. Options quotes from Derive.
      </footer>
    </main>
  );
}

function QuoteAnswer({
  quote,
  sized,
  scenarios,
  points,
  history,
  loading,
  quotedAt,
  showMath,
  onToggleMath,
  greekRows,
  blinkHref,
  quantity,
  previewOpen,
  onTogglePreview,
}: {
  quote: Quote;
  sized: ReturnType<typeof sizeProtection>;
  scenarios: ReturnType<typeof protectionScenarios>;
  points: ReturnType<typeof payoffPoints>;
  history: string | null;
  loading: boolean;
  quotedAt: Date | null;
  showMath: boolean;
  onToggleMath: () => void;
  greekRows: [string, string | number | undefined][];
  blinkHref: string | null;
  quantity: number | null;
  previewOpen: boolean;
  onTogglePreview: () => void;
}) {
  const mismatch = Math.abs(quote.targetGapPct) > 2;
  const lead =
    sized != null
      ? leadSentence({
          premiumUsd: sized.premium,
          worstLossUsd: sized.worstLoss,
          worstLossPct: sized.worstLossPct,
          historicalWorstPct: quote.historicalWorstDrawdownPct,
        })
      : null;
  const memo = quoteMemo({
    listed: true,
    asset: quote.currency,
    tenorDays: String(quote.tenorDays),
    instrument: quote.instrumentName,
    allIn: quote.allInWorstCasePct.toFixed(2),
    premium: quote.ask.toFixed(2),
  });

  return (
    <div className={loading ? "opacity-70" : undefined}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--muted)] uppercase">
            Protection quote
          </p>
          <h2 className="figure mt-2 text-[1.85rem] leading-none tracking-tight">
            Expires {formatExpiry(quote.expiryUnix)}
          </h2>
          <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
            Strike {money(quote.strike)} · {distancePhrase(quote.strikePctBelowSpot)} today’s{" "}
            {money(quote.spot)}
          </p>
        </div>
        <p className="shrink-0 pt-1 text-xs text-[var(--muted)]">
          {loading ? "Updating" : quotedAt ? `Updated ${formatTime(quotedAt)}` : null}
        </p>
      </div>
      {lead ? <p className="mt-5 text-[15px] leading-6">{lead}</p> : null}

      {mismatch && (
        <p className="mt-5 rounded-lg bg-[var(--paper)] px-3 py-2.5 text-sm leading-6 text-[var(--ink)]">
          You asked for about {quote.targetLossPct}%. The closest listed put caps the loss near{" "}
          {quote.allInWorstCasePct.toFixed(1)}%.
        </p>
      )}
      {sized?.illustrative && quote.minimumAmount != null && (
        <p className="mt-3 rounded-lg bg-[var(--paper)] px-3 py-2.5 text-sm leading-6 text-[var(--ink)]">
          Derive’s minimum size for this put is {formatQty(quote.minimumAmount)} {quote.currency}.
          Amounts below that are illustrative.
        </p>
      )}

      {sized ? (
        <>
          <dl className="mt-8 grid gap-6 sm:grid-cols-3">
            <Figure
              label="You pay"
              value={money(sized.premium)}
              hint="Premium, paid up front"
            />
            <Figure
              label="Floor"
              value={money(sized.floor)}
              hint="What the coins are worth if price finishes at or below the strike"
              tone="protected"
            />
            <Figure
              label={sized.worstLoss >= 0 ? "Most you can lose" : "Worst result"}
              value={money(Math.abs(sized.worstLoss))}
              hint={`${sized.worstLossPct.toFixed(1)}% of today’s ${money(sized.spotValue)}`}
              tone={sized.worstLoss >= 0 ? "loss" : "protected"}
            />
          </dl>

          <div className="mt-8">
            <p className="text-sm text-[var(--muted)]">
              Value of this amount. The put line has the premium already taken out.
            </p>
            <div className="mt-3">
              <PayoffChart points={points} spot={quote.spot} strike={quote.strike} />
            </div>
          </div>

          {scenarios && (
            <div className="mt-8">
              <h3 className="text-sm font-medium">Versus today’s price</h3>
              <div className="mt-3 hidden grid-cols-[minmax(0,1.5fr)_1fr_1fr] gap-3 text-xs text-[var(--muted)] sm:grid">
                <span />
                <span>Without a put</span>
                <span>With this put</span>
              </div>
              <ul className="divide-y divide-[var(--line)]">
                {scenarios.map((scenario) => (
                  <li
                    key={scenario.id}
                    className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1.5fr)_1fr_1fr] sm:items-baseline sm:gap-3"
                  >
                    <div>
                      <p className="text-sm">{SCENARIO_LABELS[scenario.id]}</p>
                      <p className="text-xs text-[var(--muted)]">At {money(scenario.price)}</p>
                    </div>
                    <Pnl label="Without a put" value={scenario.unprotectedPnl} />
                    <Pnl label="With this put" value={scenario.protectedPnl} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-6 text-sm leading-6 text-[var(--muted)]">
            {history ??
              "Recent drawdown data is unavailable, so this quote does not compare against past drops."}
          </p>
        </>
      ) : (
        <p className="mt-8 text-sm leading-6 text-[var(--muted)]">
          Enter an amount to see what this put costs and the floor it sets.
        </p>
      )}

      <div className="mt-8 flex flex-col gap-3 border-t border-[var(--line)] pt-6">
        <a
          href={quote.deriveUrl}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg bg-[var(--ink)] px-4 py-3 text-center text-sm font-semibold text-[var(--paper)] transition-opacity duration-150 hover:opacity-90"
        >
          Open this put on Derive
        </a>
        <button
          type="button"
          onClick={onToggleMath}
          className="text-sm text-[var(--ink)] underline-offset-4 hover:underline"
          aria-expanded={showMath}
        >
          {showMath ? "Hide the calculation" : "How this number is calculated"}
        </button>
        {showMath && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <Meta label="Spot" value={money(quote.spot)} />
            <Meta label="Strike" value={`${money(quote.strike)} · ${strikeRelation(quote.strikePctBelowSpot)}`} />
            <Meta label="Premium per coin" value={money(quote.ask)} />
            <Meta
              label="Contracts"
              value={
                quantity != null
                  ? `${formatQty(quantity)} · 1 contract covers 1 ${quote.currency}`
                  : "—"
              }
            />
            {quote.amountStep != null && (
              <Meta label="Order step" value={`${formatQty(quote.amountStep)} ${quote.currency}`} />
            )}
            {quote.minimumAmount != null && (
              <Meta label="Minimum size" value={`${formatQty(quote.minimumAmount)} ${quote.currency}`} />
            )}
            <Meta label="Premium currency" value="USDC" />
            <div className="col-span-2">
              <dt className="text-xs text-[var(--muted)]">Instrument</dt>
              <dd className="num mt-1 text-sm">{quote.instrumentName}</dd>
            </div>
            {greekRows.map(([key, value]) => (
              <Meta key={key} label={GREEK_LABELS[key] ?? key} value={formatGreek(key, value)} />
            ))}
          </dl>
        )}
        {blinkHref && (
          <div className="mt-2 flex flex-col gap-3">
            <button
              type="button"
              onClick={onTogglePreview}
              className="min-h-11 rounded-lg border border-[var(--line)] px-4 py-3 text-center text-sm font-semibold"
            >
              Save this quote
            </button>
            {previewOpen ? (
              <div className="rounded-lg bg-[var(--paper)] px-3 py-3 text-sm leading-6">
                <p>{memo}</p>
                <p className="mt-2 text-xs text-[var(--muted)]">
                  The signature stores this sentence. It does not buy the put.
                </p>
                <a href={blinkHref} className="mt-3 inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline">
                  Open the Blink
                </a>
              </div>
            ) : null}
          </div>
        )}
        <p className="text-center text-xs leading-5 text-[var(--muted)]">
          The Blink signs a Solana memo that records this quote. It does not purchase the Derive put.
        </p>
      </div>
    </div>
  );
}

function HistoryAnswer({
  pick,
  quote,
  loading,
  error,
  tenorDays,
  quantity,
  previewOpen,
  onTogglePreview,
}: {
  pick: HistoryPick;
  quote: HistoryQuote | null;
  loading: boolean;
  error: string | null;
  tenorDays: number;
  quantity: number | null;
  previewOpen: boolean;
  onTogglePreview: () => void;
}) {
  const worst = quote?.historicalWorstDrawdownPct;
  const bagSentence =
    quote && quantity != null && quote.spot != null && worst != null
      ? unlistedSentence({
          symbol: pick.symbol,
          tenorDays,
          windowDays: quote.historyWindowDays,
          worstPct: worst,
          worstUsd: quantity * quote.spot * (worst / 100),
        })
      : !loading
        ? unlistedSentence({
            symbol: pick.symbol,
            tenorDays,
            windowDays: quote?.historyWindowDays ?? 90,
            worstPct: null,
            worstUsd: null,
          })
        : null;
  const memo = quoteMemo({
    listed: false,
    asset: pick.symbol,
    tenorDays: String(tenorDays),
    worstPct: worst != null ? worst.toFixed(1) : undefined,
  });
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const params = new URLSearchParams({
    currency: pick.symbol,
    tenorDays: String(tenorDays),
    listed: "0",
    instrument: "no listed put",
  });
  if (worst != null) params.set("worst", worst.toFixed(1));
  const blinkHref = `${origin}/api/actions/protect?${params.toString()}`;
  return (
    <div>
      <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--muted)] uppercase">No listed put</p>
      <h2 className="figure mt-2 text-[1.85rem] leading-none tracking-tight">{pick.symbol}</h2>
      {loading ? <p className="mt-4 text-sm text-[var(--muted)]">Reading the recent drop…</p> : null}
      {error ? <p className="mt-4 text-sm text-[var(--loss)]">{error}</p> : null}
      {quote && bagSentence ? <p className="mt-5 text-[15px] leading-6">{bagSentence}</p> : null}
      <p className="mt-3 text-sm text-[var(--muted)]">Data provided by CoinGecko.</p>
      <div className="mt-8 flex flex-col gap-3 border-t border-[var(--line)] pt-6">
        <button
          type="button"
          onClick={onTogglePreview}
          className="min-h-11 rounded-lg bg-[var(--ink)] px-4 py-3 text-center text-sm font-semibold text-[var(--paper)]"
        >
          Save this quote
        </button>
        {previewOpen ? (
          <div className="rounded-lg bg-[var(--paper)] px-3 py-3 text-sm leading-6">
            <p>{memo}</p>
            <p className="mt-2 text-xs text-[var(--muted)]">
              The signature stores this sentence. It does not buy a put.
            </p>
            <a href={blinkHref} className="mt-3 inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline">
              Open the Blink
            </a>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function WalletNote({
  connected,
  currency,
  loading,
  error,
  balance,
}: {
  connected: boolean;
  currency: string;
  loading: boolean;
  error: string | null;
  balance: number | null;
}) {
  if (!connected) {
    return (
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
        {currency === "SOL"
          ? "Connect a wallet to fill this from your SOL balance, or type an amount."
          : "Type an amount. ETH and BTC are not in a Solana wallet."}
      </p>
    );
  }
  if (loading) {
    return <p className="mt-2 text-xs text-[var(--muted)]">Checking wallet…</p>;
  }
  if (error) {
    return <p className="mt-2 text-xs text-[var(--loss)]">{error}</p>;
  }
  if (currency !== "SOL") {
    return (
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
        ETH and BTC are entered by hand. The wallet scan is Solana.
      </p>
    );
  }
  if (balance == null) {
    return <p className="mt-2 text-xs text-[var(--muted)]">No SOL in this wallet.</p>;
  }
  return null;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-sm text-[var(--muted)]">{label}</p>
      {children}
    </div>
  );
}

function Choice({
  children,
  onClick,
  selected,
}: {
  children: ReactNode;
  onClick: () => void;
  selected: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-11 rounded-lg px-3 py-2 text-sm motion-safe:transition-colors motion-safe:duration-150 ${
        selected
          ? "bg-[var(--ink)] font-semibold text-[var(--paper)]"
          : "border border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-white"
      }`}
    >
      {children}
    </button>
  );
}

function Figure({
  label,
  value,
  hint,
  tone = "ink",
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "ink" | "protected" | "loss";
}) {
  const color =
    tone === "protected" ? "text-[var(--protected)]" : tone === "loss" ? "text-[var(--loss)]" : "text-[var(--ink)]";
  return (
    <div>
      <dt className="text-xs text-[var(--muted)]">{label}</dt>
      <dd className={`figure mt-1 text-[clamp(1.5rem,2.2vw,2rem)] leading-none tracking-tight ${color}`}>
        {value}
      </dd>
      <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{hint}</p>
    </div>
  );
}

function Pnl({ label, value }: { label: string; value: number }) {
  return (
    <p className="flex items-baseline justify-between gap-3 sm:block">
      <span className="text-xs text-[var(--muted)] sm:hidden">{label}</span>
      <span className={`figure text-lg leading-none ${pnlClass(value)}`}>{signedMoney(value)}</span>
    </p>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--muted)]">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  );
}

function QuoteSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      <div className="h-3 w-28 animate-pulse rounded bg-[var(--paper)]" />
      <div className="h-8 w-48 animate-pulse rounded bg-[var(--paper)]" />
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div className="h-16 animate-pulse rounded bg-[var(--paper)]" />
        <div className="h-16 animate-pulse rounded bg-[var(--paper)]" />
        <div className="h-16 animate-pulse rounded bg-[var(--paper)]" />
      </div>
      <div className="mt-2 h-40 animate-pulse rounded bg-[var(--paper)]" />
    </div>
  );
}

function balanceFor(holdings: Holding[], currency: string): number | null {
  const total = holdings.reduce((sum, holding) => {
    if (holding.symbol?.toUpperCase() !== currency || holding.amount == null || holding.amount <= 0) {
      return sum;
    }
    return sum + holding.amount;
  }, 0);
  return total > 0 ? total : null;
}

function parseAmount(text: string): number | null {
  const trimmed = text.trim().replace(/,/g, "");
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function formatAmountInput(n: number) {
  return String(Number(n.toFixed(4)));
}

function formatQty(n: number) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function money(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function signedMoney(value: number) {
  const abs = money(Math.abs(value));
  if (value < -0.005) return `−${abs}`;
  if (value > 0.005) return `+${abs}`;
  return money(0);
}

function pnlClass(value: number) {
  if (value < -0.005) return "text-[var(--loss)]";
  if (value > 0.005) return "text-[var(--protected)]";
  return "text-[var(--ink)]";
}

function distancePhrase(pctBelowSpot: number) {
  const pct = Math.abs(pctBelowSpot).toFixed(1);
  return pctBelowSpot >= 0 ? `${pct}% below` : `${pct}% above`;
}

function strikeRelation(pctBelowSpot: number) {
  return `${distancePhrase(pctBelowSpot)} spot`;
}

function formatExpiry(unix: number) {
  const date = new Date(unix * 1000);
  const sameYear = date.getUTCFullYear() === new Date().getUTCFullYear();
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatGreek(key: string, value: string | number | undefined) {
  if (value == null) return "—";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value);
  if (key === "iv" && Math.abs(n) <= 3) return `${(n * 100).toFixed(1)}%`;
  return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function readableError(message: string) {
  const match = message.match(/"error_message"\s*:\s*"([^"]+)"/);
  if (!match) return message;
  const prefix = message.split(":")[0]?.trim();
  return prefix ? `${prefix}: ${match[1]}` : match[1];
}
