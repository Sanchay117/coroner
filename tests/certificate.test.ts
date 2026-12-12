import { describe, expect, it } from "vitest";
import { graduationText, interval, writeCertificate, type Inputs } from "../lib/certificate";
import type { Candle } from "../lib/market";
import type { Receipt, TokenMarket } from "../lib/types";

const NOW = Date.parse("2026-12-12T00:00:00Z");
const DAY = 86_400;
const t0 = Date.parse("2026-05-12T00:00:00Z") / 1000;
const receipt: Receipt = { endpoint: "GET /api/v3/onchain/test", fetchedAt: "2026-12-12T00:00:00Z", source: "CoinGecko API" };

function market(over: Partial<TokenMarket> = {}): TokenMarket {
  return {
    mint: "M",
    name: "Mewjack",
    symbol: "MEWJACK",
    image: null,
    priceUsd: 0.00001,
    liquidityUsd: 40,
    volume24hUsd: 0,
    lastTradeAt: new Date((t0 + 20 * DAY) * 1000).toISOString(),
    launchpad: null,
    topPool: "P",
    ...over,
  };
}

function inputs(over: Partial<Inputs> = {}): Inputs {
  const candles: Candle[] = [
    [t0, 0.0001, 0.0002, 0.00001, 0.00001, 50_000], // launch day: -90%, busiest day
    [t0 + 5 * DAY, 0.00001, 0.000012, 0.000009, 0.00001, 900],
    [t0 + 20 * DAY, 0.00001, 0.00001, 0.00001, 0.00001, 12],
  ];
  return {
    mint: "M",
    market: market(),
    marketReceipt: receipt,
    info: null,
    pools: { data: [{ address: "P", name: "MEWJACK / SOL", dex: "pump-fun", createdAt: new Date(t0 * 1000).toISOString(), reserveUsd: 40, volume24hUsd: 0 }], receipt },
    candles: { data: candles.reverse(), receipt },
    liquidity: null,
    now: NOW,
    ...over,
  };
}

describe("writeCertificate", () => {
  it("names a launch-day dump as the cause and lays out Part I newest first", () => {
    const c = writeCertificate(inputs({ market: market({ launchpad: { completed: false, graduationPct: 0, completedAt: null, migratedPool: null } }) }));
    expect(c.deceased).toBe(true);
    expect(c.cause.code).toBe("dumped");
    expect(c.cause.title).toBe("Dumped on launch day");
    expect(c.born.where).toBe("Pump.fun");
    expect(c.livedDays).toBe(20);
    expect(c.chain[0].code).toBe("drained");
    expect(c.chain[0].interval).toBe("at death");
    // all three began on launch day: nearer causes first, the bonding curve last
    expect(c.chain.map((l) => l.code)).toEqual(["drained", "faded", "dumped", "never_graduated"]);
    expect(c.chain.find((l) => l.code === "dumped")!.interval).toBe("20 days");
    // a 0% graduation figure is CoinGecko's "unknown", never quoted
    expect(c.chain.find((l) => l.code === "never_graduated")!.text).not.toContain("of the way");
    expect(c.busiestDay?.volumeUsd).toBe(50_000);
    expect(c.chart[0][0]).toBe(t0);
  });

  it("calls a coin with no market 'never traded'", () => {
    const c = writeCertificate(inputs({ market: null, pools: null, candles: null }));
    expect(c.cause.code).toBe("no_market");
    expect(c.deceased).toBe(true);
    expect(c.chain).toHaveLength(1);
  });

  it("does not certify a coin that still trades", () => {
    const c = writeCertificate(inputs({ market: market({ liquidityUsd: 80_000, lastTradeAt: new Date(NOW - 3600_000).toISOString() }) }));
    expect(c.deceased).toBe(false);
    expect(c.cause.code).toBe("alive");
    expect(c.chain).toHaveLength(0);
  });

  it("puts a pulled-liquidity removal first, with its transaction", () => {
    const c = writeCertificate(
      inputs({
        liquidity: {
          pool: "P",
          receipt,
          data: [{ kind: "remove", at: new Date((t0 + 2 * DAY) * 1000).toISOString(), txHash: "TX1", from: "Rugger1111111111111111111111111111111111111", usd: 42_000 }],
        },
      }),
    );
    expect(c.cause.code).toBe("liquidity_pulled");
    expect(c.cause.evidence[0].link).toBe("https://solscan.io/tx/TX1");
  });

  it("flags copycats in Part II", () => {
    const c = writeCertificate(inputs({ market: market({ symbol: `URMOM${String.fromCodePoint(0x3164)}` }) }));
    expect(c.symbol).toBe("URMOM");
    expect(c.impostorOf).toBe("URMOM");
    expect(c.complications[0].text).toContain("copycat");
  });
});

describe("interval", () => {
  it("speaks in days, months and years", () => {
    expect(interval("2026-01-01T00:00:00Z", "2026-01-01T05:00:00Z")).toBe("same day");
    expect(interval("2026-01-01T00:00:00Z", "2026-01-15T00:00:00Z")).toBe("14 days");
    expect(interval("2026-01-01T00:00:00Z", "2026-07-01T00:00:00Z")).toBe("6 months");
    expect(interval("2024-01-01T00:00:00Z", "2026-07-01T00:00:00Z")).toBe("2 years");
  });
});

describe("graduationText", () => {
  it("never shows a real but tiny figure as 0%", () => {
    expect(graduationText(0.3)).toBe("under 1%");
  });
  it("treats 0 and missing as no figure", () => {
    expect(graduationText(0)).toBeNull();
    expect(graduationText(null)).toBeNull();
  });
  it("rounds, and never says 100% for a coin that didn't finish", () => {
    expect(graduationText(36.6)).toBe("37%");
    expect(graduationText(99.7)).toBe("99%");
  });
});
