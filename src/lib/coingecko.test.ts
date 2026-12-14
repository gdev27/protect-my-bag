import { describe, expect, it } from "vitest";
import { holdingsFromWalletPayload } from "./coingecko";

describe("holdingsFromWalletPayload", () => {
  it("reads the wallet object CoinGecko returns now", () => {
    const holdings = holdingsFromWalletPayload({
      data: {
        attributes: {
          balances: [
            {
              address: "11111111111111111111111111111111",
              symbol: "SOL",
              name: "Solana",
              balance: "2.5",
              price_usd: "50",
              value_usd: "125",
            },
            {
              address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
              symbol: "USDC",
              balance: "10",
              value_usd: "0.001",
            },
          ],
        },
      },
    });
    expect(holdings[0]).toMatchObject({
      tokenAddress: "11111111111111111111111111111111",
      symbol: "SOL",
      amount: 2.5,
      valueUsd: 125,
    });
    expect(holdings[1]?.tokenAddress).toBe("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  });

  it("still reads the older list of token rows", () => {
    const holdings = holdingsFromWalletPayload({
      data: [{ attributes: { token_address: "mint", symbol: "BONK", amount: "4", value_usd: "1" } }],
    });
    expect(holdings).toEqual([
      {
        tokenAddress: "mint",
        symbol: "BONK",
        name: null,
        amount: 4,
        priceUsd: null,
        valueUsd: 1,
      },
    ]);
  });
});
