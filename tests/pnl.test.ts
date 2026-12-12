import { beforeEach, describe, expect, it, vi } from "vitest";

// The trade history decides what coins cost and which ones were never bought, so how much of it
// Coroner reads, and how it adds it up, matters. CoinGecko is replaced with pages built here.

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

interface Trade {
  bought: number;
  sold: number;
  buyUsd: number;
  sellUsd: number;
  reported?: number;
}

/** A PnL record. By default the coin was bought for $10 (10 tokens) and half sold for $20: $15 of profit. */
const stat = (address: string, t: Partial<Trade> = {}) => {
  const { bought, sold, buyUsd, sellUsd, reported } = { bought: 10, sold: 5, buyUsd: 10, sellUsd: 20, reported: 15, ...t };
  return {
    network: "solana",
    address,
    realized_pnl_usd: String(reported),
    unrealized_pnl_usd: null,
    average_buy_price_usd: String(bought ? buyUsd / bought : 0),
    total_buy_count: bought ? 1 : 0,
    total_sell_count: sold ? 1 : 0,
    total_buy_token_amount: String(bought),
    total_sell_token_amount: String(sold),
    total_buy_usd: String(buyUsd),
    total_sell_usd: String(sellUsd),
  };
};

const state = {
  total: 0,
  pages: new Map<number, ReturnType<typeof stat>[]>(),
  missing: new Set<number>(),
  asked: [] as number[],
};

vi.mock("../lib/cg", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/cg")>();
  return {
    ...real,
    cgGet: async (path: string) => {
      const page = Number(new URL(`https://x${path}`).searchParams.get("page"));
      state.asked.push(page);
      if (state.missing.has(page)) return null;
      return {
        data: { data: { attributes: { total_realized_pnl_usd: "999999", total_unrealized_pnl_usd: null, total_tokens: state.total, token_stats: state.pages.get(page) ?? [] } } },
        receipt: { endpoint: path, fetchedAt: "2026-12-12T00:00:00Z", source: "CoinGecko API" },
      };
    },
  };
});

const { boughtRealized, getWalletPnl, unrecordedSold } = await import("../lib/market");

describe("boughtRealized", () => {
  it("matches CoinGecko when the wallet sold no more than it bought", () => {
    expect(boughtRealized(10, 5, 10, 20)).toBe(15); // bought at $1, sold 5 at $4
  });
  it("leaves out tokens sold beyond those bought, which have no known cost", () => {
    // Bought 100 SOL at $58.37, sold 105 at $58.37: CoinGecko would call the extra 5 pure profit.
    expect(boughtRealized(100, 105, 5_837, 6_128.85)).toBeCloseTo(0, 6);
  });
  it("counts nothing for a coin that was never bought, like an airdrop sold", () => {
    expect(boughtRealized(0, 1_000, 0, 47_000_000)).toBe(0);
  });
});

describe("unrecordedSold", () => {
  it("is what the tokens sold beyond those bought brought in", () => {
    expect(unrecordedSold(10, 15, 30)).toBe(10); // 5 extra at $2 each
    expect(unrecordedSold(0, 4, 8)).toBe(8); // never bought: the whole sale
    expect(unrecordedSold(10, 5, 20)).toBe(0); // sold less than bought
  });
});

describe("getWalletPnl", () => {
  beforeEach(() => {
    state.total = 0;
    state.pages = new Map();
    state.missing = new Set();
    state.asked = [];
  });

  it("reads a short history in full and leaves SOL and dollars out of realized profit", async () => {
    state.total = 450;
    const quiet = { sold: 0, sellUsd: 0, reported: 0 };
    state.pages.set(1, [stat(SOL, { reported: 9_000 }), stat("MemeA"), ...Array.from({ length: 298 }, (_, i) => stat(`Filler${i}`, quiet))]);
    state.pages.set(2, [
      stat(USDC, { sold: 900, sellUsd: 900, reported: 2_000 }),
      stat("MemeB", { sold: 10, sellUsd: 4, reported: -6 }),
      stat("Gift", { bought: 0, buyUsd: 0, sold: 100, sellUsd: 50, reported: 50 }),
      ...Array.from({ length: 147 }, (_, i) => stat(`Late${i}`, quiet)),
    ]);
    const pnl = await getWalletPnl("Wallet");
    expect(state.asked.sort()).toEqual([1, 2]);
    expect(pnl?.complete).toBe(true);
    expect(pnl?.trades.has("MemeB")).toBe(true);
    expect(pnl?.realizedUsd).toBe(9); // MemeA +15, MemeB -6, Gift unknown; SOL and USDC left out
    expect(pnl?.unrecordedSoldUsd).toBe(50); // the Gift sale; USDC's 890 extra dollars are left out
    expect(pnl?.realizedAllUsd).toBe(999_999); // CoinGecko's own total is kept for reference
    expect(pnl?.trades.get("MemeA")?.reportedRealizedUsd).toBe(15);
    expect(pnl?.receipts).toHaveLength(2);
  });

  it("stops at the first page of a bot-sized history and adds nothing up", async () => {
    state.total = 58_955;
    state.pages.set(1, [stat("Top", { reported: 11_000_000 })]);
    const pnl = await getWalletPnl("Bot");
    expect(state.asked).toEqual([1]);
    expect(pnl?.complete).toBe(false);
    expect(pnl?.realizedUsd).toBeNull();
    expect(pnl?.unrecordedSoldUsd).toBeNull();
    expect(pnl?.tokensTraded).toBe(58_955);
  });

  it("refuses to call a history complete when a page is missing", async () => {
    state.total = 700;
    state.pages.set(1, [stat("A")]);
    state.missing.add(3);
    await expect(getWalletPnl("Wallet")).rejects.toThrow(/left out a page/);
  });

  it("returns null when CoinGecko has no history for the wallet", async () => {
    state.missing.add(1);
    expect(await getWalletPnl("Fresh")).toBeNull();
  });
});
