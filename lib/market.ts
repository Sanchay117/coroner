// Typed wrappers around the CoinGecko onchain endpoints Coroner uses.

import { cgGet, cgMode, num, type Fetched } from "./cg";
import type { LaunchpadInfo, Receipt, TokenMarket, TokenTrades } from "./types";

const NET = "solana";

// ---- Tokens data (many at once) ------------------------------------------------------------------

interface TokenAttrs {
  address: string;
  name: string | null;
  symbol: string | null;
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
  };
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

export interface WalletPnl {
  realizedUsd: number | null;
  unrealizedUsd: number | null;
  tokensTraded: number;
  trades: Map<string, TokenTrades>;
  complete: boolean;
  receipts: Receipt[];
}

/** Pages through the wallet's PnL until it has every mint in `want` (or hits the page cap). */
export async function getWalletPnl(owner: string, want: Set<string>, maxPages = 6): Promise<WalletPnl | null> {
  const trades = new Map<string, TokenTrades>();
  const receipts: Receipt[] = [];
  let first: PnlResponse["data"]["attributes"] | null = null;
  let complete = false;
  for (let page = 1; page <= maxPages; page++) {
    const r = await cgGet<PnlResponse>(`/onchain/wallets/${owner}/pnl?networks=${NET}&per_page=300&page=${page}`, {
      ttl: 600,
      proOnly: true,
    });
    if (!r) return page === 1 ? null : { ...summarize(first!), trades, complete, receipts };
    receipts.push(r.receipt);
    const attrs = r.data.data.attributes;
    if (!first) first = attrs;
    for (const s of attrs.token_stats ?? []) {
      trades.set(s.address, {
        mint: s.address,
        avgBuyUsd: num(s.average_buy_price_usd),
        boughtAmount: num(s.total_buy_token_amount) ?? 0,
        soldAmount: num(s.total_sell_token_amount) ?? 0,
        buyUsd: num(s.total_buy_usd) ?? 0,
        sellUsd: num(s.total_sell_usd) ?? 0,
        realizedUsd: num(s.realized_pnl_usd),
        unrealizedUsd: num(s.unrealized_pnl_usd),
        buyCount: s.total_buy_count ?? 0,
        sellCount: s.total_sell_count ?? 0,
      });
    }
    const gotAll = [...want].every((m) => trades.has(m));
    const lastPage = (attrs.token_stats?.length ?? 0) < 300;
    if (lastPage) {
      complete = true;
      break;
    }
    if (gotAll) break;
  }
  return { ...summarize(first!), trades, complete, receipts };

  function summarize(a: PnlResponse["data"]["attributes"]) {
    return {
      realizedUsd: num(a?.total_realized_pnl_usd),
      unrealizedUsd: num(a?.total_unrealized_pnl_usd),
      tokensTraded: a?.total_tokens ?? 0,
    };
  }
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
}

interface PoolsResponse {
  data: {
    attributes: { address: string; name: string; pool_created_at: string | null; reserve_in_usd: string | null; volume_usd?: { h24?: string | null } };
    relationships?: { dex?: { data?: { id: string } } };
  }[];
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
  const r = await cgGet<LiquidityResponse>(`/onchain/networks/${NET}/pools/${pool}/liquidity_events?per_page=100`, {
    ttl: 6 * 3600,
    proOnly: true,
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
