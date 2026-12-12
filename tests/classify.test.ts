import { describe, expect, it } from "vitest";
import {
  buildHolding,
  classify,
  cleanName,
  deadOnlyByTradeAge,
  fmtPrice,
  isImpostor,
  lookalikeOf,
  sellable,
  shownName,
  shownSymbol,
  summarize,
  tradedRecently,
} from "../lib/classify";
import type { TokenAccount, TokenMarket, TokenTrades } from "../lib/types";

const NOW = Date.parse("2026-12-12T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function acct(over: Partial<TokenAccount> = {}): TokenAccount {
  return {
    account: "Acc1111111111111111111111111111111111111111",
    mint: "Mint111111111111111111111111111111111111111",
    program: "token",
    amountRaw: "1000000",
    decimals: 6,
    uiAmount: 1,
    lamports: 2_039_280,
    frozen: false,
    isNative: false,
    closeBlocker: null,
    ...over,
  };
}

function market(over: Partial<TokenMarket> = {}): TokenMarket {
  return {
    mint: "Mint111111111111111111111111111111111111111",
    name: "Example",
    symbol: "EX",
    image: null,
    priceUsd: 1,
    liquidityUsd: 50_000,
    volume24hUsd: 1000,
    lastTradeAt: daysAgo(0.1),
    launchpad: null,
    topPool: null,
    ...over,
  };
}

const bought: TokenTrades = { mint: "Mint111111111111111111111111111111111111111", avgBuyUsd: 2, boughtAmount: 10, soldAmount: 9, buyUsd: 20, sellUsd: 30, realizedUsd: 12, reportedRealizedUsd: 12, unrealizedUsd: null, buyCount: 2, sellCount: 1 };

describe("tradedRecently", () => {
  const at = new Date(NOW).toISOString();
  // Real case, 13 Dec 2026: SPOTIFY WRAPPED, dead with $59 of liquidity, traded 5 hours before the examination.
  it("holds back a dead coin that traded within the week", () => {
    expect(tradedRecently({ status: "spam", market: market({ liquidityUsd: 59, lastTradeAt: daysAgo(0.2) }) }, at)).toBe(true);
    expect(tradedRecently({ status: "dead", market: market({ liquidityUsd: 1, lastTradeAt: daysAgo(6.9) }) }, at)).toBe(true);
  });
  it("ticks a coin quiet for a week or more, an empty account, or a coin with no trade on record", () => {
    expect(tradedRecently({ status: "dead", market: market({ liquidityUsd: 1, lastTradeAt: daysAgo(7.1) }) }, at)).toBe(false);
    expect(tradedRecently({ status: "empty", market: market({ lastTradeAt: daysAgo(0.1) }) }, at)).toBe(false);
    expect(tradedRecently({ status: "dead", market: market({ lastTradeAt: null }) }, at)).toBe(false);
    expect(tradedRecently({ status: "dead", market: null }, at)).toBe(false);
  });
});

describe("classify", () => {
  it("calls a token alive when it trades and has liquidity", () => {
    expect(classify(acct(), market(), bought, true, NOW).status).toBe("alive");
  });
  it("calls it dead after 30 days without a trade", () => {
    expect(classify(acct(), market({ lastTradeAt: daysAgo(31) }), bought, true, NOW).status).toBe("dead");
  });
  it("calls it dead under $100 of liquidity even if bots still trade", () => {
    expect(classify(acct(), market({ liquidityUsd: 40 }), bought, true, NOW).status).toBe("dead");
  });
  it("calls it dying under $5,000 of liquidity", () => {
    expect(classify(acct(), market({ liquidityUsd: 2000 }), bought, true, NOW).status).toBe("dying");
  });
  it("calls it dying after a week of silence", () => {
    expect(classify(acct(), market({ lastTradeAt: daysAgo(10) }), bought, true, NOW).status).toBe("dying");
  });
  it("calls an unknown token dead", () => {
    expect(classify(acct(), null, null, false, NOW).status).toBe("dead");
  });
  it("calls a dead token the wallet never bought spam, but only when the whole history was read", () => {
    expect(classify(acct(), market({ lastTradeAt: daysAgo(90) }), null, true, NOW).status).toBe("spam");
    // Only part of the history read: a missing record proves nothing.
    expect(classify(acct(), market({ lastTradeAt: daysAgo(90) }), null, false, NOW).status).toBe("dead");
  });
  it("trusts a coin's own record showing no buys, even in a partly read history", () => {
    const received: TokenTrades = { ...bought, buyCount: 0, boughtAmount: 0, avgBuyUsd: null };
    expect(classify(acct(), market({ lastTradeAt: daysAgo(90) }), received, false, NOW).status).toBe("spam");
    expect(classify(acct(), market({ lastTradeAt: daysAgo(90) }), bought, false, NOW).status).toBe("dead");
  });
  it("leaves empty, frozen and collectible accounts in their own groups", () => {
    expect(classify(acct({ amountRaw: "0", uiAmount: 0 }), market(), null, true, NOW).status).toBe("empty");
    expect(classify(acct({ frozen: true }), market(), null, true, NOW).status).toBe("frozen");
    expect(classify(acct({ decimals: 0 }), market(), null, true, NOW).status).toBe("nft");
  });
  it("spots copycats that hide invisible characters", () => {
    const HANGUL_FILLER = String.fromCodePoint(0x3164);
    const fake = market({ symbol: `URMOM${HANGUL_FILLER}`, lastTradeAt: daysAgo(60) });
    expect(isImpostor(fake)).toBe(true);
    expect(isImpostor(market({ symbol: "URMOM" }))).toBe(false);
    expect(cleanName(`URMOM${HANGUL_FILLER}`)).toBe("URMOM");
    expect(isImpostor(market({ name: `zero${String.fromCodePoint(0x200b)}width` }))).toBe(true);
    expect(classify(acct(), fake, bought, true, NOW).status).toBe("spam");
  });

  const TOP = [
    { id: "official-trump", name: "Official Trump", symbol: "trump" },
    { id: "usd-coin", name: "USDC", symbol: "usdc" },
  ];
  it("spots a coin CoinGecko doesn't list that uses a top Solana coin's symbol", () => {
    expect(lookalikeOf(market({ symbol: "TRUMP", coinId: null }), TOP)?.id).toBe("official-trump");
    expect(lookalikeOf(market({ symbol: "$usdc", coinId: null }), TOP)?.id).toBe("usd-coin");
    // Listed on CoinGecko: the real coin, or a different listed coin, is never a copycat.
    expect(lookalikeOf(market({ symbol: "TRUMP", coinId: "official-trump" }), TOP)).toBeNull();
    expect(lookalikeOf(market({ symbol: "MEWJACK", coinId: null }), TOP)).toBeNull();
  });
  it("buries a dead copycat as spam, but never one that still trades", () => {
    const lookalike = TOP[0];
    expect(classify(acct(), market({ symbol: "TRUMP", lookalike, lastTradeAt: daysAgo(60) }), bought, true, NOW).status).toBe("spam");
    const dying = classify(acct(), market({ symbol: "TRUMP", lookalike, liquidityUsd: 2000 }), bought, true, NOW);
    expect(dying.status).toBe("dying");
    expect(dying.reason).toContain("copycat");
    const alive = classify(acct(), market({ symbol: "TRUMP", lookalike }), bought, true, NOW);
    expect(alive.status).toBe("alive");
    expect(alive.reason).toContain("Official Trump");
  });
  it("checks every pool only for coins dead by trade age alone", () => {
    expect(deadOnlyByTradeAge(market({ lastTradeAt: daysAgo(40), liquidityUsd: 14_291 }), NOW)).toBe(true);
    expect(deadOnlyByTradeAge(market({ lastTradeAt: daysAgo(40), liquidityUsd: 40 }), NOW)).toBe(false); // dead by liquidity anyway
    expect(deadOnlyByTradeAge(market({ lastTradeAt: daysAgo(10) }), NOW)).toBe(false);
    expect(deadOnlyByTradeAge(market({ lastTradeAt: null }), NOW)).toBe(false);
  });
});

describe("shown names", () => {
  // Real names from wallets examined on 12 Dec 2026. Slurs are split in the source on purpose.
  it("hides slurs and hate symbols, so the symbol falls back to the mint address", () => {
    expect(shownSymbol("卐")).toBe("");
    expect(shownName("Swastika Coin")).toBe("Name hidden");
    expect(shownName("nig" + "gercoin")).toBe("Name hidden");
    expect(shownName("Re" + "tardCoin")).toBe("Name hidden");
    expect(shownName("Go" + "yim")).toBe("Name hidden");
  });
  it("leaves crude jokes and lookalike words alone", () => {
    expect(shownName("Cock in Cup")).toBe("Cock in Cup");
    expect(shownName("Nazir")).toBe("Nazir");
    expect(shownName("Spicy Cat")).toBe("Spicy Cat");
    expect(shownSymbol(`URMOM${String.fromCodePoint(0x3164)}`)).toBe("URMOM");
  });
});

describe("fmtPrice", () => {
  it("keeps three significant digits on tiny prices", () => {
    expect(fmtPrice(0.00001234)).toBe("$0.0000123");
    expect(fmtPrice(0.001)).toBe("$0.001");
    expect(fmtPrice(0.0523)).toBe("$0.0523");
    expect(fmtPrice(2.5)).toBe("$2.50");
    expect(fmtPrice(0)).toBe("$0");
    expect(fmtPrice(null)).toBe("unknown");
  });
});

describe("value and loss", () => {
  it("never counts a dead token as worth anything, and caps a thin one at half its liquidity", () => {
    expect(sellable("dead", 99_000, 0.81)).toBe(0);
    expect(sellable("dying", 10_000, 3000)).toBe(1500);
    expect(sellable("alive", 100, 1_000_000)).toBe(100);
  });

  it("adds the cost of dead bags to realized PnL", () => {
    const deadT: TokenTrades = { ...bought, mint: "D", avgBuyUsd: 50, boughtAmount: 10, soldAmount: 0, realizedUsd: 0, sellCount: 0 };
    const dead = buildHolding(acct({ mint: "D", uiAmount: 10, amountRaw: "10000000" }), market({ mint: "D", lastTradeAt: daysAgo(100), priceUsd: 3 }), deadT, true, null, NOW);
    const live = buildHolding(acct({ mint: "L", uiAmount: 1 }), market({ mint: "L", priceUsd: 2 }), { ...bought, mint: "L" }, true, null, NOW);
    expect(dead.costHeldUsd).toBe(500);
    expect(dead.sellableUsd).toBe(0);
    const s = summarize([dead, live], 212, true);
    // realized 212 + live worth 2 - (dead cost 500 + live cost 2)
    expect(s.costDeadUsd).toBe(500);
    expect(s.realResultUsd).toBeCloseTo(212 + 2 - 502);
    expect(s.buryableAccounts).toBe(1);
  });

  it("values only the tokens the wallet bought, so an airdrop on top adds nothing", () => {
    // Bought 10 at $2 and sold none; 90 more arrived by airdrop. All 100 could sell for $3 each.
    const t: TokenTrades = { ...bought, mint: "A", avgBuyUsd: 2, boughtAmount: 10, soldAmount: 0, realizedUsd: 0 };
    const h = buildHolding(acct({ mint: "A", uiAmount: 100 }), market({ mint: "A", priceUsd: 3 }), t, true, null, NOW);
    expect(h.sellableUsd).toBe(300);
    expect(h.boughtSellableUsd).toBe(30);
    expect(h.costHeldUsd).toBe(20);
    const s = summarize([h], 0, true);
    expect(s.valueHeldUsd).toBe(300);
    expect(s.valueBoughtUsd).toBe(30);
    expect(s.realResultUsd).toBe(10);
    // A coin with no buy on record counts for nothing in the real result.
    const gift = buildHolding(acct({ mint: "G", uiAmount: 5 }), market({ mint: "G", priceUsd: 4 }), null, true, null, NOW);
    expect(gift.boughtSellableUsd).toBe(0);
    expect(summarize([gift], 0, true).realResultUsd).toBe(0);
  });

  it("leaves SOL and dollars out of what the coins held cost and could sell for", () => {
    const usdcT: TokenTrades = { ...bought, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", avgBuyUsd: 1, boughtAmount: 500, soldAmount: 0 };
    const usdc = buildHolding(acct({ mint: usdcT.mint, uiAmount: 500 }), market({ mint: usdcT.mint, priceUsd: 1, liquidityUsd: 50_000_000 }), usdcT, true, null, NOW);
    expect(usdc.status).toBe("alive");
    const s = summarize([usdc], 0, true);
    expect(s.valueHeldUsd).toBe(0);
    expect(s.costHeldUsd).toBe(0);
    expect(s.counts.alive).toBe(1);
  });

  it("hides the loss lines when PnL is unknown instead of guessing", () => {
    const h = buildHolding(acct(), market({ lastTradeAt: daysAgo(100) }), null, false, null, NOW);
    const s = summarize([h], null, false);
    expect(s.realResultUsd).toBeNull();
    expect(s.costDeadUsd).toBeNull();
  });
});
