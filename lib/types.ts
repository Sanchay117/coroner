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
  lastTradeAt: string | null;
  launchpad: LaunchpadInfo | null;
  topPool: string | null;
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
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  buyCount: number;
  sellCount: number;
}

export type Status =
  | "alive" // trading normally
  | "dying" // thin liquidity or going quiet; sell while you can
  | "dead" // no trades for a month or no liquidity left
  | "spam" // dead, and CoinGecko has no record of the wallet buying it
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
  /** True if the name or symbol hides invisible characters, a trick copycat tokens use. */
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
  /** All-time realized PnL on Solana, as CoinGecko reports it. */
  realizedUsd: number | null;
  /** What the wallet paid for tokens it still holds. */
  costHeldUsd: number | null;
  /** Of that, what it paid for tokens that are now dead, spam or frozen. */
  costDeadUsd: number | null;
  /** The most the tokens it still holds could sell for today, dead ones at zero. */
  valueHeldUsd: number;
  /** Realized PnL plus held value minus held cost. */
  realResultUsd: number | null;
  /** Lamports locked in accounts Coroner can close. */
  reclaimableLamports: number;
  buryableAccounts: number;
}

export interface Autopsy {
  wallet: string;
  examinedAt: string;
  mode: "pro" | "public";
  summary: Summary;
  holdings: Holding[];
  /** Coins left out because CoinGecko didn't answer for them (never treated as dead). */
  unchecked: number;
  /** False when anything was left out or didn't load, so the site re-checks soon instead of keeping it. */
  complete: boolean;
  receipts: Record<string, Receipt>;
  notes: string[];
}
