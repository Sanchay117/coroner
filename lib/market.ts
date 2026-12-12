// Typed wrappers around the CoinGecko onchain endpoints Coroner uses.

import { BASE_MINTS } from "./base-mints";
import { CgError, cgGet, cgMode, num, type Fetched } from "./cg";
import { TRADE_HISTORY_LIMIT, type LaunchpadInfo, type Receipt, type TokenMarket, type TokenTrades, type TopCoin } from "./types";

const NET = "solana";

// ---- Tokens data (many at once) ------------------------------------------------------------------

interface TokenAttrs {
  address: string;
  name: string | null;
  symbol: string | null;
  coingecko_coin_id?: string | null;
  image_url: string | null;
  price_usd: string | null;
  total_reserve_in_usd: string | null;
  volume_usd?: { h24?: string | null } | null;
  last_trade_timestamp?: string | number | null;
  launchpad_details?: {
    graduation_percentage?: number | string | null;
    completed?: boolean | null;
    completed_at?: string | null;
    migrated_destination_pool_address?: string | null;
  } | null;
}
interface MultiResponse {
  data: { id: string; attributes: TokenAttrs; relationships?: { top_pools?: { data?: { id: string }[] } } }[];
}

function toLaunchpad(d: TokenAttrs["launchpad_details"]): LaunchpadInfo | null {
  if (!d) return null;
  return {
    completed: Boolean(d.completed),
    graduationPct: num(d.graduation_percentage),
    completedAt: d.completed_at ?? null,
    migratedPool: d.migrated_destination_pool_address ?? null,
  };
}

function unixToIso(v: string | number | null | undefined): string | null {
  const n = num(v);
  if (!n) return null;
  return new Date((n < 1e12 ? n * 1000 : n)).toISOString();
}

export function toMarket(a: TokenAttrs, topPoolId?: string): TokenMarket {
  return {
    mint: a.address,
    name: a.name,
    symbol: a.symbol,
    image: a.image_url && !a.image_url.includes("missing") ? a.image_url : null,
    priceUsd: num(a.price_usd),
    liquidityUsd: num(a.total_reserve_in_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    lastTradeAt: unixToIso(a.last_trade_timestamp),
    launchpad: toLaunchpad(a.launchpad_details),
    topPool: topPoolId ? topPoolId.replace(/^solana_/, "") : null,
    coinId: a.coingecko_coin_id ?? null,
  };
}

// ---- Solana's top coins, to spot copycats -----------------------------------------------------------

/** How many of Solana's top coins by market cap a copycat is checked against. */
export const TOP_COINS = 100;

interface MarketsRow {
  id: string;
  name: string;
  symbol: string;
}

/**
 * Solana's top coins by market cap on CoinGecko (its "Solana Ecosystem" category). A token CoinGecko
 * doesn't list that uses one of their symbols is a copycat. Not on the public API, so null without a key.
 */
export async function getTopSolanaCoins(): Promise<Fetched<TopCoin[]> | null> {
  const r = await cgGet<MarketsRow[]>(
    `/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=${TOP_COINS}&page=1`,
    { ttl: 24 * 3600 },
  );
  if (!r) return null;
  return { receipt: r.receipt, data: (r.data ?? []).map((c) => ({ id: c.id, name: c.name, symbol: c.symbol })) };
}

/**
 * Market data for many tokens, in batches. A batch that fails (rate limit, outage) is reported in
 * `failed` rather than thrown: those coins are unchecked, which is not the same as dead.
 */
export async function getTokensMarket(mints: string[]): Promise<{ markets: Map<string, TokenMarket>; receipts: Receipt[]; failed: string[] }> {
  const size = cgMode() === "pro" ? 50 : 30;
  const markets = new Map<string, TokenMarket>();
  const receipts: Receipt[] = [];
  const failed: string[] = [];
  const batches: string[][] = [];
  for (let i = 0; i < mints.length; i += size) batches.push(mints.slice(i, i + size));
  const results = await Promise.all(
    batches.map((b) =>
      cgGet<MultiResponse>(`/onchain/networks/${NET}/tokens/multi/${b.join(",")}?include=top_pools&include_inactive_source=true`, {
        ttl: 900,
      }).catch((e: unknown) => {
        console.warn("market batch failed:", (e as Error).message.slice(0, 120));
        failed.push(...b);
        return null;
      }),
    ),
  );
  for (const r of results) {
    if (!r) continue;
    receipts.push(r.receipt);
    for (const t of r.data.data ?? []) {
      const m = toMarket(t.attributes, t.relationships?.top_pools?.data?.[0]?.id);
      markets.set(m.mint, m);
    }
  }
  return { markets, receipts, failed };
}

// ---- SOL price, to show returned deposits in dollars ---------------------------------------------

const WSOL = "So11111111111111111111111111111111111111112";

interface SimplePriceResponse {
  data: { attributes: { token_prices: Record<string, string | null> } };
}

export async function getSolPriceUsd(): Promise<number | null> {
  // On the slow public API this would hold up every examination, so it is a Pro-only nicety.
  if (cgMode() !== "pro") return null;
  try {
    const r = await cgGet<SimplePriceResponse>(`/onchain/simple/networks/${NET}/token_price/${WSOL}`, { ttl: 300 });
    return num(r?.data.data.attributes.token_prices?.[WSOL]);
  } catch {
    return null;
  }
}

// ---- Wallet PnL (Analyst plan) ---------------------------------------------------------------------

interface PnlStat {
  network: string;
  address: string;
  realized_pnl_usd: string | null;
  unrealized_pnl_usd: string | null;
  average_buy_price_usd: string | null;
  total_buy_count: number;
  total_sell_count: number;
  total_buy_token_amount: string | null;
  total_sell_token_amount: string | null;
  total_buy_usd: string | null;
  total_sell_usd: string | null;
}
interface PnlResponse {
  data: {
    attributes: {
      total_realized_pnl_usd: string | null;
      total_unrealized_pnl_usd: string | null;
      total_tokens: number;
      token_stats: PnlStat[];
    };
  };
}

/** The most records CoinGecko returns per page. */
const PNL_PAGE = 300;

export interface WalletPnl {
  /** Different coins the wallet has traded on Solana, by CoinGecko's count. */
  tokensTraded: number;
  /**
   * Every coin's record was read. Only then does a missing record mean the wallet never bought a coin,
   * and only then can the records be added up: CoinGecko lists them most profitable first, so a partial
   * read would leave out the losers.
   */
  complete: boolean;
  /**
   * Realized profit or loss on every coin except SOL, dollars and staked SOL, counting only tokens the
   * wallet is recorded buying (see boughtRealized). Null unless complete.
   */
  realizedUsd: number | null;
  /**
   * What the wallet got for tokens it sold beyond those it is recorded buying (SOL and dollars left
   * out). Their cost is unknown, so realizedUsd leaves them out and the site says how much. Null unless
   * complete.
   */
  unrecordedSoldUsd: number | null;
  /** CoinGecko's own total for the wallet, SOL and dollars included. */
  realizedAllUsd: number | null;
  trades: Map<string, TokenTrades>;
  receipts: Receipt[];
}

/**
 * Profit on as many tokens as the wallet is recorded buying, at CoinGecko's average buy and sell prices.
 * Tokens sold beyond that came from elsewhere (an airdrop, a transfer in, SOL from an exchange) and have
 * no known cost, so they are left out. CoinGecko's own figure counts them at zero cost, so a wallet that
 * sells SOL for less than it paid can still show a large profit on it, from SOL it moved in from an
 * exchange (README, "The real result", has a measured example).
 */
export function boughtRealized(bought: number, sold: number, buyUsd: number, sellUsd: number): number {
  if (!(bought > 0) || !(sold > 0)) return 0;
  return Math.min(bought, sold) * (sellUsd / sold - buyUsd / bought);
}

/** What the tokens sold beyond those bought brought in, at the average sell price: the part left out. */
export function unrecordedSold(bought: number, sold: number, sellUsd: number): number {
  if (!(sold > 0)) return 0;
  return Math.max(sold - Math.max(bought, 0), 0) * (sellUsd / sold);
}

function toTrades(s: PnlStat): TokenTrades {
  const boughtAmount = num(s.total_buy_token_amount) ?? 0;
  const soldAmount = num(s.total_sell_token_amount) ?? 0;
  const buyUsd = num(s.total_buy_usd) ?? 0;
  const sellUsd = num(s.total_sell_usd) ?? 0;
  return {
    mint: s.address,
    avgBuyUsd: num(s.average_buy_price_usd),
    boughtAmount,
    soldAmount,
    buyUsd,
    sellUsd,
    realizedUsd: boughtRealized(boughtAmount, soldAmount, buyUsd, sellUsd),
    reportedRealizedUsd: num(s.realized_pnl_usd),
    unrealizedUsd: num(s.unrealized_pnl_usd),
    buyCount: s.total_buy_count ?? 0,
    sellCount: s.total_sell_count ?? 0,
  };
}

/**
 * Reads a wallet's trade history from CoinGecko. The first page says how many coins it covers; a
 * history of up to TRADE_HISTORY_LIMIT coins is then read in full, a longer one (a bot, usually) is
 * left at the first page and marked incomplete.
 */
export async function getWalletPnl(owner: string): Promise<WalletPnl | null> {
  const path = (page: number) => `/onchain/wallets/${owner}/pnl?networks=${NET}&per_page=${PNL_PAGE}&page=${page}`;
  const first = await cgGet<PnlResponse>(path(1), { ttl: 600, proOnly: true });
  if (!first) return null;
  const head = first.data.data.attributes;
  const tokensTraded = head.total_tokens ?? 0;
  const stats = [...(head.token_stats ?? [])];
  const receipts = [first.receipt];
  const complete = tokensTraded <= TRADE_HISTORY_LIMIT;
  const pages = Math.ceil(tokensTraded / PNL_PAGE);
  if (complete && pages > 1) {
    const rest = await Promise.all(
      Array.from({ length: pages - 1 }, (_, i) => cgGet<PnlResponse>(path(i + 2), { ttl: 600, proOnly: true })),
    );
    for (const r of rest) {
      if (!r) throw new Error("CoinGecko left out a page of this wallet's trade history");
      receipts.push(r.receipt);
      stats.push(...(r.data.data.attributes.token_stats ?? []));
    }
  }
  const trades = new Map<string, TokenTrades>();
  for (const s of stats) trades.set(s.address, toTrades(s));
  let realized = 0;
  let unrecorded = 0;
  for (const t of trades.values()) {
    if (BASE_MINTS.has(t.mint)) continue;
    realized += t.realizedUsd ?? 0;
    unrecorded += unrecordedSold(t.boughtAmount, t.soldAmount, t.sellUsd);
  }
  return {
    tokensTraded,
    complete,
    realizedUsd: complete ? realized : null,
    unrecordedSoldUsd: complete ? unrecorded : null,
    realizedAllUsd: num(head.total_realized_pnl_usd),
    trades,
    receipts,
  };
}

// ---- Wallet balances (Analyst plan, Solana since Dec 1 2026) ---------------------------------------

interface BalancesResponse {
  data: {
    attributes: {
      total_value_usd: string | null;
      total_holdings: number;
      balances: { address: string; token_type: string; value_usd: string | null; price_usd: string | null; total_reserve_in_usd: string | null }[];
    };
  };
}

export interface WalletBalances {
  totalValueUsd: number | null;
  holdings: number;
  byMint: Map<string, { valueUsd: number | null; priceUsd: number | null; reserveUsd: number | null }>;
  receipt: Receipt;
}

export async function getWalletBalances(owner: string): Promise<WalletBalances | null> {
  const byMint: WalletBalances["byMint"] = new Map();
  let first: Fetched<BalancesResponse> | null = null;
  for (let page = 1; page <= 5; page++) {
    const r = await cgGet<BalancesResponse>(`/onchain/wallets/${owner}/balances?networks=${NET}&per_page=100&page=${page}`, {
      ttl: 300,
      proOnly: true,
    });
    if (!r) break;
    if (!first) first = r;
    const list = r.data.data.attributes.balances ?? [];
    for (const b of list) {
      byMint.set(b.address, { valueUsd: num(b.value_usd), priceUsd: num(b.price_usd), reserveUsd: num(b.total_reserve_in_usd) });
    }
    if (list.length < 100) break;
  }
  if (!first) return null;
  return {
    totalValueUsd: num(first.data.data.attributes.total_value_usd),
    holdings: first.data.data.attributes.total_holdings,
    byMint,
    receipt: first.receipt,
  };
}

// ---- Single-token detail for death certificates ----------------------------------------------------

export interface TokenInfo {
  gtScore: number | null;
  gtVerified: boolean;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isHoneypot: string | null;
  developerAddress: string | null;
  developerHoldingPct: number | null;
  holders: number | null;
  top10Pct: number | null;
  categories: string[];
  twitter: string | null;
  websites: string[];
}

interface InfoResponse {
  data: {
    attributes: {
      gt_score?: number | null;
      gt_verified?: boolean;
      mint_authority?: string | null;
      freeze_authority?: string | null;
      is_honeypot?: string | boolean | null;
      developer_address?: string | null;
      developer_holding_percentage?: string | null;
      holders?: { count?: number | null; distribution_percentage?: { top_10?: string | null } | null } | null;
      categories?: string[];
      twitter_handle?: string | null;
      websites?: string[];
    };
  };
}

export async function getTokenInfo(mint: string): Promise<Fetched<TokenInfo> | null> {
  const r = await cgGet<InfoResponse>(`/onchain/networks/${NET}/tokens/${mint}/info`, { ttl: 3600 });
  if (!r) return null;
  const a = r.data.data.attributes;
  return {
    receipt: r.receipt,
    data: {
      gtScore: num(a.gt_score),
      gtVerified: Boolean(a.gt_verified),
      mintAuthority: a.mint_authority ?? null,
      freezeAuthority: a.freeze_authority ?? null,
      isHoneypot: a.is_honeypot === undefined || a.is_honeypot === null ? null : String(a.is_honeypot),
      developerAddress: a.developer_address ?? null,
      developerHoldingPct: num(a.developer_holding_percentage),
      holders: num(a.holders?.count),
      top10Pct: num(a.holders?.distribution_percentage?.top_10),
      categories: a.categories ?? [],
      twitter: a.twitter_handle ?? null,
      websites: a.websites ?? [],
    },
  };
}

export interface PoolSummary {
  address: string;
  name: string;
  dex: string | null;
  createdAt: string | null;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  /** The last trade in this pool. */
  lastTradeAt: string | null;
}

interface PoolsResponse {
  data: {
    attributes: {
      address: string;
      name: string;
      pool_created_at: string | null;
      reserve_in_usd: string | null;
      volume_usd?: { h24?: string | null };
      last_trade_timestamp?: string | number | null;
    };
    relationships?: { dex?: { data?: { id: string } } };
  }[];
}

/**
 * The latest trade in any of a token's pools. CoinGecko's token-level last trade (and price) follow a
 * single "top pool", which can be a dead side pool while the coin still trades elsewhere: deltaV's top
 * pool last traded on 26 Aug 2025, its bonding curve on 3 Dec 2026.
 */
export function latestPoolTrade(pools: PoolSummary[]): string | null {
  let best: string | null = null;
  for (const p of pools) {
    if (p.lastTradeAt && (!best || Date.parse(p.lastTradeAt) > Date.parse(best))) best = p.lastTradeAt;
  }
  return best;
}

export async function getTokenPools(mint: string): Promise<Fetched<PoolSummary[]> | null> {
  const r = await cgGet<PoolsResponse>(`/onchain/networks/${NET}/tokens/${mint}/pools?include_inactive_source=true`, { ttl: 3600 });
  if (!r) return null;
  return {
    receipt: r.receipt,
    data: (r.data.data ?? []).map((p) => ({
      address: p.attributes.address,
      name: p.attributes.name,
      dex: p.relationships?.dex?.data?.id ?? null,
      createdAt: p.attributes.pool_created_at,
      reserveUsd: num(p.attributes.reserve_in_usd),
      volume24hUsd: num(p.attributes.volume_usd?.h24),
      lastTradeAt: unixToIso(p.attributes.last_trade_timestamp),
    })),
  };
}

/** [unix seconds, open, high, low, close, volumeUsd], newest first as the API returns them. */
export type Candle = [number, number, number, number, number, number];

interface OhlcvResponse {
  data: { attributes: { ohlcv_list: Candle[] } };
}

/** Daily candles for a token's life. Pro: token OHLCV across its most liquid pool; public: its top pool. */
export async function getDailyCandles(mint: string, topPool: string | null): Promise<Fetched<Candle[]> | null> {
  if (cgMode() === "pro") {
    const r = await cgGet<OhlcvResponse>(
      `/onchain/networks/${NET}/tokens/${mint}/ohlcv/day?limit=1000&include_inactive_source=true`,
      { ttl: 6 * 3600, proOnly: true },
    );
    if (r && r.data.data.attributes.ohlcv_list.length) return { receipt: r.receipt, data: r.data.data.attributes.ohlcv_list };
  }
  if (!topPool) return null;
  const r = await cgGet<OhlcvResponse>(`/onchain/networks/${NET}/pools/${topPool}/ohlcv/day?limit=1000`, { ttl: 6 * 3600 });
  if (!r) return null;
  return { receipt: r.receipt, data: r.data.data.attributes.ohlcv_list ?? [] };
}

export interface LiquidityEvent {
  kind: "add" | "remove";
  at: string;
  txHash: string;
  from: string;
  usd: number | null;
}

interface LiquidityResponse {
  data: { attributes: { kind: "add" | "remove"; block_timestamp: string; tx_hash: string; tx_from_address: string; volume_in_usd: string | null } }[];
}

/** Liquidity adds and removes for a pool (Analyst plan; history from May 2026). */
export async function getLiquidityEvents(pool: string): Promise<Fetched<LiquidityEvent[]> | null> {
  // 50 is CoinGecko's most per page: per_page=100 drew a 400 for every pool it tracks, so no
  // certificate could ever name "Liquidity pulled".
  const r = await cgGet<LiquidityResponse>(`/onchain/networks/${NET}/pools/${pool}/liquidity_events?per_page=50`, {
    ttl: 6 * 3600,
    proOnly: true,
  }).catch((e: unknown) => {
    // CoinGecko keeps these only for some exchanges: on Solana, PumpSwap pools, but not pump.fun's
    // launchpad, Raydium, Orca or Meteora (82 dead coins checked, 12 Dec 2026). "Not tracked" is an
    // answer, not a failure, so it must not leave the certificate incomplete (and refetched on every view).
    if (e instanceof CgError && e.status === 400 && /not tracked/i.test(e.message)) return null;
    throw e;
  });
  if (!r) return null;
  return {
    receipt: r.receipt,
    data: (r.data.data ?? []).map((e) => ({
      kind: e.attributes.kind,
      at: e.attributes.block_timestamp,
      txHash: e.attributes.tx_hash,
      from: e.attributes.tx_from_address,
      usd: num(e.attributes.volume_in_usd),
    })),
  };
}
