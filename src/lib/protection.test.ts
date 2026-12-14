import { describe, expect, it } from "vitest";
import {
  allInWorstCaseLoss,
  deriveCurrencyForHolding,
  historySentence,
  leadSentence,
  ohlcHistoryDays,
  payoffPoints,
  pickExpiryUnix,
  pickPutForTargetLoss,
  plainEnglishProtection,
  protectionScenarios,
  quoteMemo,
  rankExpiriesByTenor,
  sizeProtection,
  unlistedSentence,
  worstCloseToCloseDrawdown,
} from "./protection";

describe("allInWorstCaseLoss", () => {
  it("computes (spot - strike + ask) / spot", () => {
    expect(allInWorstCaseLoss({ spot: 100, strike: 90, ask: 2 })).toBeCloseTo(0.12);
  });
});

describe("pickPutForTargetLoss", () => {
  it("picks nearest all-in to target", () => {
    const puts = [
      { instrumentName: "A", strike: 95, ask: 1, bid: 0.8, expiryUnix: 1, index: 100 },
      { instrumentName: "B", strike: 90, ask: 2, bid: 1.8, expiryUnix: 1, index: 100 },
      { instrumentName: "C", strike: 80, ask: 8, bid: 7, expiryUnix: 1, index: 100 },
    ];
    const picked = pickPutForTargetLoss(puts, 100, 0.12);
    expect(picked?.put.instrumentName).toBe("B");
    expect(picked?.allIn).toBeCloseTo(0.12);
  });
});

describe("pickExpiryUnix", () => {
  it("picks nearest future expiry to tenor", () => {
    const now = 1_700_000_000;
    const e = pickExpiryUnix([now + 3 * 86400, now + 10 * 86400, now + 40 * 86400], 7, now);
    expect(e).toBe(now + 10 * 86400);
  });
});

describe("rankExpiriesByTenor", () => {
  it("orders candidates by distance so empty books can be skipped", () => {
    const now = 1_700_000_000;
    const ranked = rankExpiriesByTenor(
      [now + 5 * 86400, now + 6 * 86400, now + 14 * 86400],
      7,
      now,
    );
    expect(ranked[0]).toBe(now + 6 * 86400);
    expect(ranked[1]).toBe(now + 5 * 86400);
  });
});

describe("worstCloseToCloseDrawdown", () => {
  it("finds worst drop in window", () => {
    const day = 86_400_000;
    const ohlc = [
      [0, 100, 100, 100, 100],
      [day, 100, 100, 100, 95],
      [2 * day, 95, 95, 95, 80],
      [10 * day, 80, 80, 80, 90],
    ];
    const w = worstCloseToCloseDrawdown(ohlc, 3);
    expect(w).toBeCloseTo(0.2);
  });
});

describe("sizeProtection", () => {
  it("scales premium, floor, and worst loss by quantity", () => {
    const sized = sizeProtection({ spot: 100, strike: 90, ask: 2, quantity: 10, minimumAmount: 1 });
    expect(sized).toMatchObject({
      spotValue: 1000,
      premium: 20,
      floor: 900,
      worstLoss: 120,
      worstLossPct: 12,
      illustrative: false,
    });
  });

  it("marks sizes under the exchange minimum as illustrative", () => {
    const sized = sizeProtection({ spot: 100, strike: 90, ask: 2, quantity: 0.4, minimumAmount: 1 });
    expect(sized?.illustrative).toBe(true);
  });

  it("rejects a non-positive amount", () => {
    expect(sizeProtection({ spot: 100, strike: 90, ask: 2, quantity: 0 })).toBeNull();
  });
});

describe("protectionScenarios", () => {
  const scenarios = protectionScenarios({ spot: 100, strike: 90, ask: 2, quantity: 10 });

  it("shows the floor on a crash under the strike, after the premium", () => {
    const crash = scenarios?.find((s) => s.id === "crash");
    expect(crash?.price).toBeCloseTo(67.5);
    expect(crash?.unprotectedPnl).toBeCloseTo(-325);
    expect(crash?.protectedPnl).toBeCloseTo(-120);
    expect(crash?.protectedValue).toBeCloseTo(880);
  });

  it("charges only the premium when price is unchanged", () => {
    const flat = scenarios?.find((s) => s.id === "flat");
    expect(flat?.unprotectedPnl).toBeCloseTo(0);
    expect(flat?.protectedPnl).toBeCloseTo(-20);
  });

  it("keeps a 25% rally minus the premium", () => {
    const up = scenarios?.find((s) => s.id === "up");
    expect(up?.price).toBeCloseTo(125);
    expect(up?.unprotectedPnl).toBeCloseTo(250);
    expect(up?.protectedPnl).toBeCloseTo(230);
  });
});

describe("payoffPoints", () => {
  it("flattens below the strike and includes the strike kink", () => {
    const points = payoffPoints({ spot: 100, strike: 90, ask: 2, quantity: 10, points: 5 });
    expect(points.some((point) => point.price === 90)).toBe(true);
    const below = points.filter((point) => point.price < 90);
    expect(below.length).toBeGreaterThan(0);
    for (const point of below) {
      expect(point.protected).toBeCloseTo(880);
    }
    const above = points.find((point) => point.price > 90);
    expect(above).toBeDefined();
    expect(above?.protected).toBeCloseTo((above?.unprotected ?? 0) - 20);
  });
});

describe("ohlcHistoryDays", () => {
  it("stays on a window CoinGecko accepts", () => {
    expect(ohlcHistoryDays(7)).toBe(90);
    expect(ohlcHistoryDays(14)).toBe(90);
    expect(ohlcHistoryDays(30)).toBe(180);
  });
});

describe("historySentence", () => {
  it("says the put is expensive when recent drops were smaller than the cap", () => {
    const text = historySentence({
      tenorDays: 7,
      windowDays: 90,
      historicalWorstPct: 6,
      historicalLossUsd: 60,
      worstLossPct: 12,
      worstLossUsd: 120,
      premiumUsd: 20,
    });
    expect(text).toContain("6.0%");
    expect(text).toContain("expensive");
  });

  it("compares a larger past drop with the capped loss", () => {
    const text = historySentence({
      tenorDays: 7,
      windowDays: 90,
      historicalWorstPct: 18,
      historicalLossUsd: 180,
      worstLossPct: 12,
      worstLossUsd: 120,
      premiumUsd: 20,
    });
    expect(text).toContain("limits a loss to 12.0%");
    expect(text).toContain("$20.00");
    expect(text).not.toContain("expensive");
  });
});

describe("plainEnglishProtection", () => {
  it("formats sentence", () => {
    const s = plainEnglishProtection({
      asset: "SOL",
      tenorDays: 7,
      allInPct: 11.4,
      premiumUsd: 3.2,
      strikePctBelowSpot: 10,
    });
    expect(s).toContain("11.4%");
    expect(s).toContain("$3.20");
  });
});

describe("bag mapping and unlisted copy", () => {
  it("maps native SOL and the wrapped ETH and BTC mints", () => {
    expect(deriveCurrencyForHolding("SOL", null)).toBe("SOL");
    expect(deriveCurrencyForHolding("SOL", "11111111111111111111111111111111")).toBe("SOL");
    expect(deriveCurrencyForHolding("ETH", "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs")).toBe("ETH");
    expect(deriveCurrencyForHolding("WBTC", "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh")).toBe("BTC");
    expect(deriveCurrencyForHolding("BONK", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263")).toBeNull();
  });

  it("states the cap against history and refuses to invent a premium", () => {
    expect(
      leadSentence({ premiumUsd: 20, worstLossUsd: 120, worstLossPct: 12, historicalWorstPct: 18 }),
    ).toContain("tighter than the worst recent drop");
    const text = unlistedSentence({
      symbol: "BONK",
      tenorDays: 7,
      windowDays: 90,
      worstPct: 22,
      worstUsd: 40,
    });
    expect(text).toContain("No listed put");
    expect(text).toContain("not a floor you can buy");
    expect(quoteMemo({ listed: false, asset: "BONK", tenorDays: "7", worstPct: "22.0" })).toContain("no listed put");
  });
});
