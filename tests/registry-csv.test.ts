import { describe, expect, it } from "vitest";
import { lossRecordCsv, lossRecordFilename } from "../lib/csv";
import { countFromMemo, memoText } from "../lib/registry";
import type { Autopsy, Holding } from "../lib/types";

describe("registry memo", () => {
  it("round-trips the count through the memo text", () => {
    expect(memoText(1)).toBe("Coroner buried 1 dead coin");
    expect(memoText(12)).toBe("Coroner buried 12 dead coins");
    expect(countFromMemo(`[28] ${memoText(12)}`)).toBe(12);
    expect(countFromMemo(memoText(1))).toBe(1);
  });

  it("ignores memos that can't be real burials", () => {
    expect(countFromMemo("Coroner buried 999 dead coins")).toBeNull();
    expect(countFromMemo("Coroner buried 0 dead coins")).toBeNull();
    expect(countFromMemo("gm")).toBeNull();
    expect(countFromMemo(null)).toBeNull();
  });
});

function holding(over: Partial<Holding>): Holding {
  return {
    account: "Acc1111111111111111111111111111111111111111",
    mint: "Mint111111111111111111111111111111111111111",
    program: "token",
    amountRaw: "1000",
    decimals: 3,
    uiAmount: 1,
    lamports: 2_039_280,
    frozen: false,
    isNative: false,
    closeBlocker: null,
    market: null,
    trades: null,
    valueUsd: null,
    sellableUsd: 0,
    boughtSellableUsd: 0,
    impostor: false,
    costHeldUsd: null,
    status: "dead",
    reason: "No trades for 3 months.",
    buryable: true,
    ...over,
  };
}

const autopsyFixture: Autopsy = {
  wallet: "Wal1et11111111111111111111111111111111111111",
  examinedAt: "2026-12-12T09:00:00.000Z",
  mode: "pro",
  summary: {
    tokens: 2,
    counts: { alive: 0, dying: 0, dead: 1, spam: 0, empty: 0, frozen: 0, nft: 1 },
    realizedUsd: 120,
    costHeldUsd: 300,
    costDeadUsd: 300,
    valueHeldUsd: 0,
    valueBoughtUsd: 0,
    unrecordedSoldUsd: 0,
    realResultUsd: -180,
    reclaimableLamports: 2_039_280,
    buryableAccounts: 1,
  },
  tradeHistory: { status: "read", coins: 12 },
  holdings: [
    holding({
      market: {
        mint: "Mint111111111111111111111111111111111111111",
        name: 'Dog "with", comma',
        symbol: "DOG",
        image: null,
        priceUsd: 0.0001,
        liquidityUsd: 12,
        volume24hUsd: 0,
        lastTradeAt: "2026-09-01T00:00:00.000Z",
        launchpad: null,
        topPool: null,
      },
      costHeldUsd: 300,
    }),
    holding({ account: "Nft11111111111111111111111111111111111111111", status: "nft", decimals: 0, buryable: false }),
  ],
  unchecked: 0,
  complete: true,
  receipts: {},
  notes: [],
};

describe("loss record CSV", () => {
  const csv = lossRecordCsv(autopsyFixture);
  const lines = csv.trim().split("\n");

  it("has a header, one row per coin (collectibles left out) and the totals", () => {
    expect(lines[0].startsWith("Coin,Symbol,Mint,Status,Why")).toBe(true);
    expect(lines[1]).toContain("DOG");
    expect(csv).not.toContain("Nft1111");
    expect(csv).toContain("Real result (USD),-180");
    expect(csv).toContain("Not tax advice");
  });

  it("quotes cells with commas and quotes", () => {
    expect(lines[1].startsWith('"Dog ""with"", comma",DOG,')).toBe(true);
  });

  it("names the file after the wallet and the day", () => {
    expect(lossRecordFilename(autopsyFixture)).toBe("coroner-loss-record-Wal1et-2026-12-12.csv");
  });
});
