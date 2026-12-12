// Decides, in plain rules a judge can read, whether each token is alive, dying, dead or spam.

import { BASE_MINTS } from "./base-mints";
import type { Holding, Status, Summary, TokenAccount, TokenMarket, TokenTrades, TopCoin } from "./types";
import { BURYABLE } from "./types";

/** The thresholds behind every verdict. Shown on the site so nobody has to guess. */
export const RULES = {
  /** No trade in this many days: dead. */
  deadDays: 30,
  /** Less than this much liquidity across all of the token's pools: dead. */
  deadLiquidityUsd: 100,
  /** No trade in this many days: dying. */
  dyingDays: 7,
  /** Less than this much liquidity: dying. */
  dyingLiquidityUsd: 5000,
} as const;

const DAY = 86_400_000;

/**
 * A dead coin that traded within RULES.dyingDays of the examination. It can still be buried, but it is
 * never ticked for the owner: burning is permanent, and a coin that traded this week reads as alive.
 */
export function tradedRecently(h: Pick<Holding, "status" | "market">, examinedAt: string): boolean {
  const at = h.status === "empty" ? null : (h.market?.lastTradeAt ?? null);
  return at !== null && Date.parse(examinedAt) - Date.parse(at) < RULES.dyingDays * DAY;
}

export function fmtUsd(n: number | null | undefined, opts: { signed?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "unknown";
  const sign = n < 0 ? "-" : opts.signed && n > 0 ? "+" : "";
  const a = Math.abs(n);
  const body =
    a >= 1e9 ? `${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(2)}M` : a >= 1e3 ? `${Math.round(a).toLocaleString("en-US")}` : a >= 1 ? a.toFixed(2) : a === 0 ? "0" : a >= 0.01 ? a.toFixed(2) : "<0.01";
  return `${sign}$${body}`;
}

/** Token prices are often tiny: keep three significant digits instead of rounding to "$0.00". */
export function fmtPrice(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "unknown";
  if (n === 0) return "$0";
  if (n >= 1) return fmtUsd(n);
  if (n >= 0.01) return `$${n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  const zeros = Math.floor(-Math.log10(n));
  if (zeros > 12) return "under $0.000000000001";
  return `$${n.toFixed(zeros + 3).replace(/0+$/, "")}`;
}

export function fmtSol(lamports: number): string {
  const sol = lamports / 1e9;
  return sol >= 1 ? sol.toFixed(3) : sol.toFixed(5);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "unknown";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function fmtSpan(days: number): string {
  if (days >= 730) return `${Math.floor(days / 365)} years`;
  if (days >= 60) return `${Math.floor(days / 30)} months`;
  if (days >= 2) return `${Math.floor(days)} days`;
  return "a day";
}

export interface Verdict {
  status: Status;
  reason: string;
}

// Characters that render as nothing: soft hyphen, Hangul fillers, zero-width and direction marks,
// braille blank, byte-order mark. Listed as code points so the source stays readable.
const INVISIBLE_POINTS = new Set([0x00ad, 0x034f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180e, 0x2800, 0x3164, 0xfeff, 0xffa0]);
const INVISIBLE_RANGES: [number, number][] = [
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
];

function invisible(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return INVISIBLE_POINTS.has(cp) || INVISIBLE_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi);
}

export function hasInvisible(s: string | null | undefined): boolean {
  return Array.from(s ?? "").some(invisible);
}

/** Symbols compared the way a wallet shows them: invisible characters, a leading $ and case ignored. */
export function symbolKey(s: string | null | undefined): string {
  return cleanName(s).replace(/^\$/, "").toLowerCase();
}

/**
 * The top Solana coin a token passes for: CoinGecko doesn't list the token as any coin, yet one of
 * Solana's top coins there has the same symbol. A fake "OFFICIAL TRUMP" has no CoinGecko id; the real
 * one is "official-trump". Null when it imitates none.
 */
export function lookalikeOf(m: TokenMarket, top: TopCoin[]): TopCoin | null {
  if (m.coinId) return null;
  const key = symbolKey(m.symbol);
  if (key.length < 2) return null;
  return top.find((c) => symbolKey(c.symbol) === key) ?? null;
}

/** How a copycat passes for another coin, in words; null if the token isn't a copycat. */
export function copycatNote(m: TokenMarket | null): string | null {
  if (!m) return null;
  if (m.lookalike) {
    return `it uses the symbol of ${m.lookalike.name} (${m.lookalike.symbol.toUpperCase()}), one of Solana's top coins, but CoinGecko doesn't list it as that coin`;
  }
  if (hasInvisible(m.name) || hasInvisible(m.symbol)) {
    return `its name hides an invisible character so it passes for ${shownSymbol(m.symbol) || "a real token"}`;
  }
  return null;
}

/**
 * Copycats pad a famous name with invisible characters so it looks identical in a wallet, or simply
 * reuse a top coin's symbol.
 */
export function isImpostor(m: TokenMarket | null): boolean {
  return copycatNote(m) !== null;
}

/**
 * True when a coin would be called dead only because its last trade on record is old, not because its
 * liquidity is gone. CoinGecko's last trade follows one pool, so these coins get every pool checked.
 */
export function deadOnlyByTradeAge(m: TokenMarket, now = Date.now()): boolean {
  if (!m.lastTradeAt) return false;
  if ((now - Date.parse(m.lastTradeAt)) / DAY < RULES.deadDays) return false;
  return !(m.liquidityUsd !== null && m.liquidityUsd < RULES.deadLiquidityUsd);
}

export function cleanName(s: string | null | undefined): string {
  return Array.from(s ?? "")
    .filter((ch) => !invisible(ch))
    .join("")
    .trim();
}

// Scam airdrops are often named after slurs or hate symbols, to provoke. Coroner shows those coins
// without their name (the mint address still identifies them). Crude jokes are left alone: this list is
// only for slurs and hate symbols.
const HIDDEN_NAME =
  /[卐卍࿕-࿘]|ᛋᛋ|ϟϟ|swastika|nigg|retard|\bhitler|\bnazis?\b|\bheil\b|\b1488\b|\bkkk\b|\bgoyim\b|\bkikes?\b|\bfag(?:g?ot)?s?\b|\btrann(?:y|ies)\b|\bchinks?\b|\bspics?\b|\bgooks?\b|\bwetbacks?\b/i;

export function isHiddenName(s: string | null | undefined): boolean {
  return HIDDEN_NAME.test(cleanName(s));
}

/** A coin's name as the site shows it: invisible characters removed, slurs and hate symbols hidden. */
export function shownName(s: string | null | undefined): string {
  return isHiddenName(s) ? "Name hidden" : cleanName(s);
}

/** A coin's symbol as the site shows it; empty when hidden, so callers fall back to the mint address. */
export function shownSymbol(s: string | null | undefined): string {
  return isHiddenName(s) ? "" : cleanName(s);
}

/**
 * `historyRead` means Coroner read the wallet's whole trade history, so a coin with no record there was
 * never bought. With only part of the history, a missing record proves nothing.
 */
export function classify(a: TokenAccount, m: TokenMarket | null, t: TokenTrades | null, historyRead: boolean, now = Date.now()): Verdict {
  if (a.frozen) return { status: "frozen", reason: "Frozen by the token's creator. Nothing can move, burn or close it." };
  if (a.decimals === 0) return { status: "nft", reason: "A collectible (no decimals). Coroner leaves these alone." };
  if (a.amountRaw === "0") {
    return { status: "empty", reason: `You hold none of it, but the empty account still locks ${fmtSol(a.lamports)} SOL.` };
  }
  if (a.isNative) return { status: "alive", reason: "Wrapped SOL. Unwrap it in your wallet." };

  let v: Verdict;
  if (!m) {
    v = { status: "dead", reason: "No trading pool on any exchange CoinGecko tracks." };
  } else {
    const days = m.lastTradeAt ? (now - Date.parse(m.lastTradeAt)) / DAY : null;
    const liq = m.liquidityUsd;
    if (days === null && (liq === null || liq < RULES.deadLiquidityUsd)) {
      v = { status: "dead", reason: "No recorded trades and no liquidity." };
    } else if (days !== null && days >= RULES.deadDays) {
      v = { status: "dead", reason: `No trades for ${fmtSpan(days)}. Last trade ${fmtDate(m.lastTradeAt)}.` };
    } else if (liq !== null && liq < RULES.deadLiquidityUsd) {
      v = { status: "dead", reason: `Only ${fmtUsd(liq)} of liquidity left across all its pools.` };
    } else if (liq !== null && liq < RULES.dyingLiquidityUsd) {
      v = { status: "dying", reason: `Only ${fmtUsd(liq)} of liquidity left. Selling more than a little will crash the price.` };
    } else if (days !== null && days >= RULES.dyingDays) {
      v = { status: "dying", reason: `Going quiet: no trades for ${fmtSpan(days)}.` };
    } else {
      v = { status: "alive", reason: `${fmtUsd(liq)} of liquidity and still trading.` };
    }
  }

  // A dead copycat is spam. One that still trades keeps its status and gets a warning: Coroner never
  // buries a coin someone could still sell.
  const copycat = copycatNote(m);
  if (copycat && v.status === "dead") {
    return { status: "spam", reason: `A copycat: ${copycat}. ${v.reason}` };
  }
  const neverBought = t ? t.buyCount === 0 : historyRead;
  if (v.status === "dead" && neverBought) {
    return { status: "spam", reason: `CoinGecko has no record of this wallet buying it. ${v.reason}` };
  }
  if (copycat) {
    return { status: v.status, reason: `${v.reason} Careful: a copycat, ${copycat}.` };
  }
  return v;
}

const NO_VALUE: ReadonlySet<Status> = new Set(["dead", "spam", "frozen", "empty", "nft"]);

/** The most a sale could bring back: paper value, capped at half the pool liquidity (the quote side). */
export function sellable(status: Status, valueUsd: number | null, liquidityUsd: number | null): number {
  if (NO_VALUE.has(status) || valueUsd === null) return 0;
  if (liquidityUsd === null) return valueUsd;
  return Math.max(0, Math.min(valueUsd, liquidityUsd / 2));
}

/** How many of the tokens held came from recorded buys: never more than were bought and not sold. */
export function boughtHeld(a: TokenAccount, t: TokenTrades | null): number {
  if (!t) return 0;
  return Math.min(a.uiAmount, Math.max(t.boughtAmount - t.soldAmount, 0));
}

/** What the wallet paid, at its average buy price, for the tokens it still holds. */
export function costHeld(a: TokenAccount, t: TokenTrades | null): number | null {
  if (!t || t.avgBuyUsd === null) return null;
  return boughtHeld(a, t) * t.avgBuyUsd;
}

const WORTHLESS: ReadonlySet<Status> = new Set(["dead", "spam", "frozen", "empty"]);

export function buildHolding(a: TokenAccount, m: TokenMarket | null, t: TokenTrades | null, historyRead: boolean, balanceValue: number | null, now = Date.now()): Holding {
  const v = classify(a, m, t, historyRead, now);
  const marketValue = balanceValue ?? (m?.priceUsd != null ? m.priceUsd * a.uiAmount : null);
  const sellableUsd = sellable(v.status, marketValue, m?.liquidityUsd ?? null);
  return {
    ...a,
    market: m,
    trades: t,
    valueUsd: marketValue,
    sellableUsd,
    boughtSellableUsd: a.uiAmount > 0 ? (sellableUsd * boughtHeld(a, t)) / a.uiAmount : 0,
    impostor: isImpostor(m),
    costHeldUsd: costHeld(a, t),
    status: v.status,
    reason: v.reason,
    buryable: BURYABLE.has(v.status) && !a.closeBlocker,
  };
}

/**
 * Adds up a wallet. The money lines (realized, paid, real result) appear only when the whole trade
 * history was read (`historyRead`), and count only tokens the wallet is recorded buying: on both sides,
 * so selling a coin at today's price never changes the real result. SOL, dollars and staked SOL are left
 * out: they are what a wallet trades with, not what it bets on.
 */
export function summarize(holdings: Holding[], realizedUsd: number | null, historyRead: boolean, unrecordedSoldUsd: number | null = null): Summary {
  const counts = { alive: 0, dying: 0, dead: 0, spam: 0, empty: 0, frozen: 0, nft: 0 } as Record<Status, number>;
  let costHeldUsd = 0;
  let costDeadUsd = 0;
  let valueHeldUsd = 0;
  let valueBoughtUsd = 0;
  let reclaimableLamports = 0;
  let buryableAccounts = 0;
  for (const h of holdings) {
    counts[h.status]++;
    if (h.buryable) {
      reclaimableLamports += h.lamports;
      buryableAccounts++;
    }
    if (h.status === "nft" || BASE_MINTS.has(h.mint)) continue;
    valueHeldUsd += h.sellableUsd;
    valueBoughtUsd += h.boughtSellableUsd;
    if (h.costHeldUsd !== null) {
      costHeldUsd += h.costHeldUsd;
      if (WORTHLESS.has(h.status)) costDeadUsd += h.costHeldUsd;
    }
  }
  return {
    tokens: holdings.length,
    counts,
    realizedUsd: historyRead ? realizedUsd : null,
    costHeldUsd: historyRead ? costHeldUsd : null,
    costDeadUsd: historyRead ? costDeadUsd : null,
    valueHeldUsd,
    valueBoughtUsd: historyRead ? valueBoughtUsd : null,
    unrecordedSoldUsd: historyRead ? unrecordedSoldUsd : null,
    realResultUsd: historyRead && realizedUsd !== null ? realizedUsd + valueBoughtUsd - costHeldUsd : null,
    reclaimableLamports,
    buryableAccounts,
  };
}

const ORDER: Record<Status, number> = { dead: 0, spam: 1, dying: 2, alive: 3, empty: 4, frozen: 5, nft: 6 };

export function sortHoldings(hs: Holding[]): Holding[] {
  return [...hs].sort(
    (x, y) =>
      ORDER[x.status] - ORDER[y.status] ||
      (y.costHeldUsd ?? 0) - (x.costHeldUsd ?? 0) ||
      y.sellableUsd - x.sellableUsd ||
      Date.parse(y.market?.lastTradeAt ?? "1970") - Date.parse(x.market?.lastTradeAt ?? "1970"),
  );
}
