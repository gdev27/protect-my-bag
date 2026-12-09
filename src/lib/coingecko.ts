const BASE = "https://pro-api.coingecko.com/api/v3";

type CacheEntry = { expires: number; data: unknown };
const cache = new Map<string, CacheEntry>();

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
  const url = new URL(path.startsWith("http") ? path : `${BASE}${path}`);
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
      "x-cg-pro-api-key": getKey(),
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

export type WalletBalances = {
  data?: Array<{
    attributes?: {
      token_address?: string;
      symbol?: string;
      name?: string;
      decimals?: number;
      amount?: string;
      price_usd?: string;
      value_usd?: string;
    };
  }>;
};

export function walletBalances(address: string) {
  return cgFetch<WalletBalances>(`/onchain/wallets/${address}/balances`, {
    ttlMs: 30_000,
    searchParams: { networks: "solana" },
  });
}

/** OHLC candles: [timestamp_ms, open, high, low, close] */
export function coinOhlc(id: string, days: number) {
  return cgFetch<number[][]>(`/coins/${id}/ohlc`, {
    ttlMs: 60_000,
    searchParams: { vs_currency: "usd", days },
  });
}
