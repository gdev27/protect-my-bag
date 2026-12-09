# Protect My Bag

**Long Tail · Consumer Apps track** — downside protection for Solana holders without Greeks.

Cap max loss on SOL / ETH / BTC using live Derive put asks + CoinGecko spot and historical OHLC. Connect a Solana wallet to value your bag. Share a Blink that records the quote as a Solana memo (honestly labeled — it does not buy the Derive put).

## Quick start

```bash
cp .env.example .env.local
# set COINGECKO_API_KEY=… (Analyst plan)
npm install
npm run dev
```

Open http://localhost:3000

```bash
npm test
npm run check-secrets
```

## How CoinGecko API is used

| Endpoint | Why |
| --- | --- |
| `GET /simple/price` | Live USD spot for SOL/ETH/BTC |
| `GET /onchain/wallets/{address}/balances?networks=solana` | Portfolio valuation after wallet connect |
| `GET /coins/{id}/ohlc` | Historical close-to-close drawdown context for the chosen tenor |

All CoinGecko calls run **server-side** only (`COINGECKO_API_KEY` never ships to the browser).

Attribution in UI footer: **Data provided by CoinGecko**.

## How Solana is used

- Phantom / Solflare wallet connect (wallet-adapter)
- Live Solana portfolio balances via CoinGecko onchain wallets API
- Solana Actions / Blink at `/api/actions/protect` + `/actions.json`
  - External link → Derive options UI
  - Transaction → Memo Program record of the quote (not a put purchase)

## Demo script (< 3 minutes)

1. Connect Phantom (or paste nothing and still load a SOL quote).
2. Show wallet holdings valued in USD (CoinGecko).
3. Set slider to 10% / 7 days → read the plain-English card (all-in worst case from live Derive ask).
4. Toggle Pro view → greeks from Derive.
5. Open Blink / Sign memo — explain it records the quote on Solana.

## Screenshots

Add 2–4 screenshots under `docs/` before submission:

- `docs/01-wallet-scan.png`
- `docs/02-protection-card.png`
- `docs/03-pro-view.png`

## Env

See `.env.example`.
