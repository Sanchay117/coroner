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
    pools: {
      data: [
        {
          address: "P",
          name: "MEWJACK / SOL",
          dex: "pump-fun",
          createdAt: new Date(t0 * 1000).toISOString(),
          reserveUsd: 40,
          volume24hUsd: 0,
          lastTradeAt: new Date((t0 + 20 * DAY) * 1000).toISOString(),
        },
      ],
      receipt,
    },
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
    // both began on launch day: the nearer cause first, the bonding curve last. A coin that crashed
    // didn't fade, so "faded" is left out.
    expect(c.chain.map((l) => l.code)).toEqual(["drained", "dumped", "never_graduated"]);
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

  it("names a copycat that hides invisible characters as the cause", () => {
    const c = writeCertificate(inputs({ market: market({ symbol: `URMOM${String.fromCodePoint(0x3164)}` }) }));
    expect(c.symbol).toBe("URMOM");
    expect(c.impostorOf).toBe("URMOM");
    expect(c.cause.code).toBe("copycat");
    expect(c.chain.some((l) => l.code === "copycat")).toBe(true);
  });

  // Real case, 12 Dec 2026: deltaV's top pool last traded on 26 Aug 2025, its bonding curve on 3 Dec 2026.
  it("keeps a coin alive when any of its pools still trades, whatever the top pool says", () => {
    const topPool = { address: "TOP", name: "ΔV / SOL", dex: "meteora", createdAt: "2025-08-26T00:00:00Z", reserveUsd: 1170, volume24hUsd: 0, lastTradeAt: "2025-08-26T02:16:46Z" };
    const curve = { address: "DBC", name: "ΔV / SOL", dex: "meteora-dbc", createdAt: "2025-08-25T00:00:00Z", reserveUsd: 83_271, volume24hUsd: 0, lastTradeAt: "2026-12-03T10:00:00Z" };
    const poolsReceipt: Receipt = { ...receipt, endpoint: "GET /api/v3/onchain/networks/solana/tokens/DV/pools" };
    const c = writeCertificate(
      inputs({
        market: market({ liquidityUsd: 97_771, lastTradeAt: "2025-08-26T02:16:46Z" }),
        pools: { data: [topPool, curve], receipt: poolsReceipt },
      }),
    );
    expect(c.deceased).toBe(false);
    expect(c.dying).toBe(true); // nine days without a trade
    expect(c.cause.title).toBe("Dying");
    expect(c.lastTrade.at).toBe("2026-12-03T10:00:00Z");
    expect(c.lastTrade.evidence?.receipt).toEqual(poolsReceipt);
    expect(c.chain).toHaveLength(0);
  });

  it("dates a death by the last trade in any pool", () => {
    const later = new Date((t0 + 40 * DAY) * 1000).toISOString();
    const side = { address: "S", name: "MEWJACK / USDC", dex: "raydium", createdAt: new Date(t0 * 1000).toISOString(), reserveUsd: 10, volume24hUsd: 0, lastTradeAt: later };
    const base = inputs();
    const c = writeCertificate({ ...base, pools: { data: [...base.pools!.data, side], receipt } });
    expect(c.deceased).toBe(true);
    expect(c.died.at).toBe(later);
    expect(c.livedDays).toBe(40);
  });

  // Real case, 12 Dec 2026: a fake "OFFICIAL TRUMP" (no CoinGecko id) held by a sample wallet.
  it("spots a copycat of one of Solana's top coins from CoinGecko's own listing", () => {
    const topCoins = { data: [{ id: "official-trump", name: "Official Trump", symbol: "trump" }], receipt: { ...receipt, endpoint: "GET /api/v3/coins/markets?category=solana-ecosystem" } };
    const fake = writeCertificate(inputs({ market: market({ name: "OFFICIAL TRUMP", symbol: "TRUMP", coinId: null }), topCoins }));
    expect(fake.cause.code).toBe("copycat");
    expect(fake.impostorOf).toBe("Official Trump (TRUMP)");
    const links = fake.cause.evidence.map((e) => e.link).filter(Boolean);
    expect(links).toEqual(["https://www.coingecko.com/en/coins/official-trump"]);
    expect(fake.receipts.map((r) => r.endpoint)).toContain("GET /api/v3/coins/markets?category=solana-ecosystem");
    // The real one is listed under that id, so it is never called a copycat.
    const real = writeCertificate(inputs({ market: market({ name: "OFFICIAL TRUMP", symbol: "TRUMP", coinId: "official-trump" }), topCoins }));
    expect(real.cause.code).not.toBe("copycat");
    expect(real.impostorOf).toBeNull();
  });

  // Real case, 12 Dec 2026: AutoFlow AI traded $1.72M on its first and only day, then had $1.33 of
  // liquidity left. Its open and close were close together, so no close-to-close fall showed it.
  it("calls a coin that peaked and crashed inside its launch day pumped and dumped", () => {
    const day: Candle = [t0, 0.00005, 0.00281, 0.00004, 0.00017, 1_720_000];
    const c = writeCertificate(
      inputs({
        market: market({ liquidityUsd: 1.33, lastTradeAt: new Date(t0 * 1000 + 3600_000).toISOString() }),
        candles: { data: [day], receipt },
      }),
    );
    expect(c.cause.title).toBe("Pumped and dumped on launch day");
    expect(c.cause.detail).toContain("fell 94%");
    expect(c.chain.map((l) => l.code)).toEqual(["drained", "dumped"]);
  });

  // Real case, 12 Dec 2026: iCoin's pools last traded on 31 Oct, but its daily candles hold $0.05
  // traded on 9 Dec at 24 times its death-day close.
  it("leaves dust traded after the last trade out of the pulse and the price at death", () => {
    const candles: Candle[] = [
      [t0, 0.0001, 0.0005, 0.0001, 0.0004, 50_000],
      [t0 + 20 * DAY, 0.0004, 0.0004, 0.000008, 0.00001, 90_000], // the day of the last trade
      [t0 + 40 * DAY, 0.0002, 0.0002, 0.0002, 0.0002, 0.05], // $0.05, 20 days later
    ];
    const c = writeCertificate(inputs({ market: market({ liquidityUsd: 0.01 }), candles: { data: candles, receipt } }));
    expect(c.deceased).toBe(true);
    expect(c.chart.map((p) => p[0])).toEqual([t0, t0 + 20 * DAY]);
    expect(c.downFromPeakPct).toBeCloseTo(0.98);
    // A later day with real volume stays: the records disagree, and both show.
    const real: Candle = [t0 + 41 * DAY, 0.0002, 0.0002, 0.0002, 0.0002, 25];
    const kept = writeCertificate(inputs({ market: market({ liquidityUsd: 0.01 }), candles: { data: [...candles, real], receipt } }));
    expect(kept.chart.map((p) => p[0])).toEqual([t0, t0 + 20 * DAY, t0 + 41 * DAY]);
  });

  it("doesn't call a fall the coin recovered from a dump", () => {
    const candles: Candle[] = [
      [t0, 0.0001, 0.0001, 0.0001, 0.0001, 1000],
      [t0 + DAY, 0.0001, 0.0001, 0.00001, 0.00001, 5000], // -90%
      [t0 + 10 * DAY, 0.00001, 0.0002, 0.00001, 0.00015, 800], // back above where it fell from
      [t0 + 20 * DAY, 0.00015, 0.00015, 0.00012, 0.00012, 12],
    ];
    const c = writeCertificate(inputs({ candles: { data: candles, receipt } }));
    expect(c.chain.some((l) => l.code === "dumped" && l.text.startsWith("Lost"))).toBe(false);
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
