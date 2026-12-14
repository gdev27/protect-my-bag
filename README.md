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

## Host

Live app: https://protect-my-bag.vercel.app

`npm run dev` is enough for a local judge. `COINGECKO_API_KEY` stays on the host.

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

1. Connect a wallet, or type an amount. The bag lists every Solana holding. SOL, Wormhole ETH, and Portal WBTC get a put quote. Anything else shows the worst recent drop and says there is no listed put.
2. Read the sentence: what it costs, the capped loss, and whether that cap is tighter than the recent drop.
3. Save this quote. The preview is the memo. The Blink stores it and does not buy the put.
4. Open Derive only if you want the listed contract.

The recording is https://youtu.be/b6V9Y0zXb8M (55 seconds, unlisted, anyone with the link).

## Screenshots

- `docs/01-wallet-scan.png`
- `docs/02-protection-card.png`
- `docs/03-pro-view.png`

## Env

See `.env.example`.
