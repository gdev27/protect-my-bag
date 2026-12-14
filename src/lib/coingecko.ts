type CacheEntry = { expires: number; data: unknown };
const cache = new Map<string, CacheEntry>();

function coinGeckoConfig() {
  const plan = (process.env.COINGECKO_API_PLAN || "demo").toLowerCase();
  if (plan === "pro") {
    return {
      base: "https://pro-api.coingecko.com/api/v3",
      header: "x-cg-pro-api-key",
    };
  }
  return {
    base: "https://api.coingecko.com/api/v3",
    header: "x-cg-demo-api-key",
  };
}

function getKey(): string {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    throw new Error("COINGECKO_API_KEY is not set");
  }
  return key;
}

export async function cgFetch<T>(
  path: string,
  opts?: { ttlMs?: number; searchParams?: Record<string, string | number | undefined> },
): Promise<T> {
  const { base, header } = coinGeckoConfig();
  const url = new URL(path.startsWith("http") ? path : `${base}${path}`);
  if (opts?.searchParams) {
    for (const [k, v] of Object.entries(opts.searchParams)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
  }
  const cacheKey = url.toString();
  const ttl = opts?.ttlMs ?? 15_000;
  const hit = cache.get(cacheKey);
  if (hit && hit.expires > Date.now()) {
    return hit.data as T;
  }

  const res = await fetch(url, {
    headers: {
      accept: "application/json",
      [header]: getKey(),
    },
    next: { revalidate: 0 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`CoinGecko ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as T;
  cache.set(cacheKey, { expires: Date.now() + ttl, data });
  return data;
}

export type SimplePrice = Record<string, Record<string, number>>;

export function simplePrice(ids: string[], vs: string[] = ["usd"]) {
  return cgFetch<SimplePrice>("/simple/price", {
    ttlMs: 15_000,
    searchParams: {
      ids: ids.join(","),
      vs_currencies: vs.join(","),
    },
  });
}

export type WalletHolding = {
  tokenAddress: string | null;
  symbol: string;
  name: string | null;
  amount: number | null;
  priceUsd: number | null;
  valueUsd: number | null;
};

type WalletRow = {
  token_address?: string;
  address?: string;
  symbol?: string;
  name?: string;
  amount?: string | number;
  balance?: string | number;
  price_usd?: string | number;
  value_usd?: string | number;
  attributes?: WalletRow;
};

function asNumber(value: string | number | undefined): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function walletRows(raw: unknown): WalletRow[] {
  if (!raw || typeof raw !== "object") return [];
  const data = (raw as { data?: unknown }).data;
  if (Array.isArray(data)) return data as WalletRow[];
  const balances = (data as { attributes?: { balances?: unknown } } | undefined)?.attributes?.balances;
  return Array.isArray(balances) ? (balances as WalletRow[]) : [];
}

/** CoinGecko has returned both a list of token rows and one wallet object with `balances`. */
export function holdingsFromWalletPayload(raw: unknown): WalletHolding[] {
  return walletRows(raw).map((row) => {
    const item = row.attributes ?? row;
    return {
      tokenAddress: item.token_address ?? item.address ?? null,
      symbol: item.symbol?.trim() || item.name?.trim() || "Token",
      name: item.name ?? null,
      amount: asNumber(item.amount ?? item.balance),
      priceUsd: asNumber(item.price_usd),
      valueUsd: asNumber(item.value_usd),
    };
  });
}

export async function walletBalances(address: string): Promise<WalletHolding[]> {
  const raw = await cgFetch<unknown>(`/onchain/wallets/${address}/balances`, {
    ttlMs: 30_000,
    searchParams: { networks: "solana" },
  });
  return holdingsFromWalletPayload(raw);
}

/** OHLC candles: [timestamp_ms, open, high, low, close] */
export function coinOhlc(id: string, days: number) {
  return cgFetch<number[][]>(`/coins/${id}/ohlc`, {
    ttlMs: 60_000,
    searchParams: { vs_currency: "usd", days },
  });
}

export async function tokenOhlcv(mint: string, days: number): Promise<number[][]> {
  const limit = Math.min(365, Math.max(days, 30));
  const body = await cgFetch<{ data?: { attributes?: { ohlcv_list?: number[][] } } }>(
    `/onchain/networks/solana/tokens/${mint}/ohlcv/day`,
    { ttlMs: 60_000, searchParams: { aggregate: 1, limit, currency: "usd" } },
  );
  const list = body.data?.attributes?.ohlcv_list ?? [];
  return list.map((row) => {
    const stamp = row[0] > 1e12 ? row[0] : row[0] * 1000;
    return [stamp, row[1], row[2], row[3], row[4]];
  });
}

export async function tokenPriceUsd(mint: string): Promise<number | null> {
  const body = await cgFetch<{ data?: { attributes?: { token_prices?: Record<string, string | number> } } }>(
    `/onchain/simple/networks/solana/token_price/${mint}`,
    { ttlMs: 20_000 },
  );
  const raw = body.data?.attributes?.token_prices?.[mint];
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}
