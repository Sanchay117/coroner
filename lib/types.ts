// Shared types for Coroner. Kept free of Next.js imports so scripts and tests can use them.

/** Where a number came from: the exact API path (never the key) and when it was fetched. */
export interface Receipt {
  endpoint: string;
  fetchedAt: string;
  source: "CoinGecko API" | "GeckoTerminal public API" | "Solana RPC";
}

/** A raw SPL token account, as read from Solana. */
export interface TokenAccount {
  account: string;
  mint: string;
  program: "token" | "token-2022";
  amountRaw: string;
  decimals: number;
  uiAmount: number;
  lamports: number;
  frozen: boolean;
  isNative: boolean;
  /** Why the account cannot be closed, if it can't. */
  closeBlocker: string | null;
}

/** What CoinGecko knows about a token's market right now. */
export interface TokenMarket {
  mint: string;
  name: string | null;
  symbol: string | null;
  image: string | null;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  /**
   * The last trade. CoinGecko's figure follows the token's top pool; when that alone would make the
   * coin dead, Coroner checks every pool and keeps the latest trade (lastTradeFromPools).
   */
  lastTradeAt: string | null;
  lastTradeFromPools?: boolean;
  launchpad: LaunchpadInfo | null;
  topPool: string | null;
  /** CoinGecko's id for the coin (such as "official-trump") when it lists the token, else null. */
  coinId?: string | null;
  /**
   * The top Solana coin this token borrows its symbol from without being it: CoinGecko doesn't list the
   * token, but one of Solana's top coins there has the same symbol. A copycat.
   */
  lookalike?: TopCoin | null;
}

/** One of Solana's top coins by market cap on CoinGecko. */
export interface TopCoin {
  id: string;
  name: string;
  symbol: string;
}

export interface LaunchpadInfo {
  completed: boolean;
  graduationPct: number | null;
  completedAt: string | null;
  migratedPool: string | null;
}

/** A wallet's trading record for one token, from CoinGecko's wallet PnL endpoint. */
export interface TokenTrades {
  mint: string;
  avgBuyUsd: number | null;
  boughtAmount: number;
  soldAmount: number;
  buyUsd: number;
  sellUsd: number;
  /** Profit on the tokens the wallet is recorded buying and then sold (Coroner's sum, from CoinGecko's totals). */
  realizedUsd: number | null;
  /** CoinGecko's own realized figure, which counts tokens sold beyond those bought at zero cost. */
  reportedRealizedUsd: number | null;
  unrealizedUsd: number | null;
  buyCount: number;
  sellCount: number;
}

export type Status =
  | "alive" // trading normally
  | "dying" // thin liquidity or going quiet; sell while you can
  | "dead" // no trades for a month or no liquidity left
  | "spam" // dead, and a copycat or a coin CoinGecko has no record of the wallet buying
  | "empty" // balance is zero, the account only holds rent
  | "frozen" // the creator froze the account: nothing can move it
  | "nft"; // decimals 0: collectibles are out of scope

export const BURYABLE: ReadonlySet<Status> = new Set(["dead", "spam", "empty"]);

export interface Holding extends TokenAccount {
  market: TokenMarket | null;
  trades: TokenTrades | null;
  /** Amount times the last traded price. Meaningless for dead tokens, so never shown as worth. */
  valueUsd: number | null;
  /** The most a sale could bring back: the paper value, capped at half the pool liquidity. 0 when dead. */
  sellableUsd: number;
  /**
   * The part of sellableUsd that comes from tokens the wallet is recorded buying. Tokens that arrived
   * another way (an airdrop, a transfer) have no known cost, so the real result leaves them out.
   */
  boughtSellableUsd: number;
  /**
   * True for a copycat: its name or symbol hides invisible characters, or it borrows the symbol of one
   * of Solana's top coins without being that coin.
   */
  impostor: boolean;
  /** What the wallet paid for the tokens it still holds (average cost), if known. */
  costHeldUsd: number | null;
  status: Status;
  /** One plain sentence: why this status. */
  reason: string;
  buryable: boolean;
}

export interface Summary {
  tokens: number;
  counts: Record<Status, number>;
  /**
   * All-time realized profit or loss on Solana, on tokens the wallet is recorded buying, added up from
   * CoinGecko's per-coin records (SOL and dollars left out).
   */
  realizedUsd: number | null;
  /** What the wallet paid for coins it still holds (SOL and dollars left out). */
  costHeldUsd: number | null;
  /** Of that, what it paid for coins that are now dead, spam or frozen. */
  costDeadUsd: number | null;
  /** The most every coin it still holds could sell for today, dead ones at zero (SOL and dollars left out). */
  valueHeldUsd: number;
  /** The same, for only the tokens it is recorded buying. Null unless the whole history was read. */
  valueBoughtUsd: number | null;
  /** What it got for tokens sold with no recorded buy: left out of realized, cost unknown. */
  unrecordedSoldUsd: number | null;
  /** Realized PnL plus what the bought coins still held could sell for, minus what they cost. */
  realResultUsd: number | null;
  /** Lamports locked in accounts Coroner can close. */
  reclaimableLamports: number;
  buryableAccounts: number;
}

/** Coroner reads a wallet's trade history in full up to this many coins (10 pages of 300, fetched together). */
export const TRADE_HISTORY_LIMIT = 3_000;

/** How much of CoinGecko's trade history for the wallet Coroner read. */
export interface TradeHistory {
  /**
   * read: every coin's record. partial: too long to read in full, so costs are left out.
   * none: CoinGecko has no record. failed: didn't load this time. off: running without a key.
   */
  status: "read" | "partial" | "none" | "failed" | "off";
  /** Different coins traded, by CoinGecko's count (0 unless read or partial). */
  coins: number;
}

export interface Autopsy {
  wallet: string;
  examinedAt: string;
  mode: "pro" | "public";
  summary: Summary;
  tradeHistory: TradeHistory;
  holdings: Holding[];
  /** Coins left out because CoinGecko didn't answer for them (never treated as dead). */
  unchecked: number;
  /**
   * Coins whose top pool had stopped trading for a month, so every pool was read: how many, how many of
   * them still trade in another pool, and how many couldn't be read (never offered for burial).
   */
  poolChecks?: { checked: number; revived: number; unconfirmed: number };
  /** False when anything was left out or didn't load, so the site re-checks soon instead of keeping it. */
  complete: boolean;
  receipts: Record<string, Receipt>;
  notes: string[];
}
