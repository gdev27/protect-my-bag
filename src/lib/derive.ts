const BASE = "https://api.derive.xyz/v3";

export type DeriveInstrument = {
  instrument_name: string;
  is_active: boolean;
  minimum_amount?: string;
  amount_step?: string;
  option_details?: {
    index: string;
    expiry: number;
    strike: string;
    option_type: "C" | "P";
    settlement_price: string | null;
  };
};

export type DeriveTicker = {
  a: string | null; // best ask
  b: string | null; // best bid
  A: string | null;
  B: string | null;
  I: string | null; // index
  M: string | null; // mark
  option_pricing?: {
    d?: string;
    t?: string;
    g?: string;
    v?: string;
    i?: string;
    r?: string;
    f?: string;
    m?: string;
    df?: string;
  } | null;
};

async function derivePost<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Derive ${res.status}: ${text.slice(0, 200)}`);
  }
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error) {
    throw new Error(json.error.message ?? "Derive error");
  }
  return json.result as T;
}

export async function listOptionInstruments(currency: string) {
  const pageSize = 1000;
  let page = 1;
  const all: DeriveInstrument[] = [];
  for (;;) {
    const result = await derivePost<{
      instruments: DeriveInstrument[];
      pagination?: { num_pages?: number };
    }>("/public/get_all_instruments", {
      instrument_type: "option",
      currency,
      expired: false,
      page,
      page_size: pageSize,
    });
    all.push(...(result.instruments ?? []));
    const pages = result.pagination?.num_pages ?? 1;
    if (page >= pages || (result.instruments?.length ?? 0) < pageSize) break;
    page += 1;
  }
  return all;
}

export async function getOptionTickers(currency: string, expiryYyyymmdd: number) {
  const result = await derivePost<{ tickers: Record<string, DeriveTicker> }>(
    "/public/get_tickers",
    {
      instrument_type: "option",
      currency,
      expiry_date: expiryYyyymmdd,
    },
  );
  return result.tickers ?? {};
}

export function expiryToYyyymmdd(unixSeconds: number): number {
  const d = new Date(unixSeconds * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return Number(`${y}${m}${day}`);
}

export async function currenciesWithLiveOptions(candidates: string[]) {
  const live: string[] = [];
  for (const c of candidates) {
    try {
      const instruments = await listOptionInstruments(c);
      if (instruments.some((i) => i.option_details)) live.push(c);
    } catch {
      // unavailable
    }
  }
  return live;
}
