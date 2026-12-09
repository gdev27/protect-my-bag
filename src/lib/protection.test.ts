import { describe, expect, it } from "vitest";
import {
  allInWorstCaseLoss,
  pickExpiryUnix,
  pickPutForTargetLoss,
  plainEnglishProtection,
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
