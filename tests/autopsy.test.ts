import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TokenAccount, TokenMarket } from "../lib/types";

// The examination talks to Solana and CoinGecko; here both are replaced so the safety rules can be
// checked on their own: a coin whose market lookup failed must never be treated as dead.

const NOW = Date.parse("2026-12-12T00:00:00Z");
const account = (mint: string, over: Partial<TokenAccount> = {}): TokenAccount => ({
  account: `acct-${mint}`,
  mint,
  program: "token",
  amountRaw: "5000",
  decimals: 3,
  uiAmount: 5,
  lamports: 2_039_280,
  frozen: false,
  isNative: false,
  closeBlocker: null,
  ...over,
});
const deadMarket = (mint: string): TokenMarket => ({
  mint,
  name: "Old Dog",
  symbol: "ODOG",
  image: null,
  priceUsd: 0.00001,
  liquidityUsd: 20,
  volume24hUsd: 0,
  lastTradeAt: "2026-08-01T00:00:00Z",
  launchpad: null,
  topPool: null,
});

const state = {
  accounts: [] as TokenAccount[],
  markets: new Map<string, TokenMarket>(),
  failed: [] as string[],
  pnlThrows: false,
};

vi.mock("../lib/solana", () => ({
  getTokenAccounts: async () => ({ accounts: state.accounts, receipt: { endpoint: "rpc", fetchedAt: "", source: "Solana RPC" } }),
}));
vi.mock("../lib/market", () => ({
  getTokensMarket: async () => ({ markets: state.markets, receipts: [], failed: state.failed }),
  getWalletPnl: async () => {
    if (state.pnlThrows) throw new Error("429");
    return null;
  },
  getWalletBalances: async () => null,
}));

const { autopsy } = await import("../lib/autopsy");

describe("autopsy safety", () => {
  beforeEach(() => {
    state.accounts = [];
    state.markets = new Map();
    state.failed = [];
    state.pnlThrows = false;
  });

  it("leaves out coins whose market lookup failed, so they can't be buried", async () => {
    state.accounts = [account("DEAD"), account("BUSY"), account("EMPTY", { amountRaw: "0", uiAmount: 0 })];
    state.markets.set("DEAD", deadMarket("DEAD"));
    state.failed = ["BUSY"];
    const a = await autopsy("Wallet", NOW);
    expect(a.holdings.map((h) => h.mint).sort()).toEqual(["DEAD", "EMPTY"]);
    expect(a.holdings.find((h) => h.mint === "DEAD")?.buryable).toBe(true);
    expect(a.notes[0]).toMatch(/1 coin couldn't be checked/);
    expect(a.unchecked).toBe(1);
    expect(a.complete).toBe(false); // so the site won't keep this partial result for long
  });

  it("marks a full examination complete", async () => {
    state.accounts = [account("DEAD")];
    state.markets.set("DEAD", deadMarket("DEAD"));
    const a = await autopsy("Wallet", NOW);
    expect(a.complete).toBe(true);
  });

  it("refuses to finish when no coin could be checked", async () => {
    state.accounts = [account("A"), account("B")];
    state.failed = ["A", "B"];
    await expect(autopsy("Wallet", NOW)).rejects.toThrow(/didn't answer/);
  });

  it("goes on without trade history when it fails, and says so", async () => {
    state.accounts = [account("DEAD")];
    state.markets.set("DEAD", deadMarket("DEAD"));
    state.pnlThrows = true;
    const a = await autopsy("Wallet", NOW);
    expect(a.summary.realizedUsd).toBeNull();
    expect(a.holdings[0].status).toBe("dead");
    expect(a.notes.join(" ")).toMatch(/trade history/);
    expect(a.complete).toBe(false);
  });
});
