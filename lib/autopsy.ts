// Examines a whole wallet: reads its token accounts from Solana, prices them with CoinGecko,
// sorts the living from the dead, and works out what the dead really cost.

import { buildHolding, deadOnlyByTradeAge, lookalikeOf, sortHoldings, summarize } from "./classify";
import { cgMode } from "./cg";
import { getTokenPools, getTokensMarket, getTopSolanaCoins, getWalletBalances, getWalletPnl, latestPoolTrade } from "./market";
import { getTokenAccounts } from "./solana";
import type { Autopsy, Receipt, TokenMarket, TradeHistory } from "./types";

const PNL_FAILED =
  "CoinGecko's trade history for this wallet didn't load this time, so what the coins cost is left out. Reload in a minute to include it.";

/** At most this many coins get every pool checked in one examination (one CoinGecko call each). */
export const POOL_CHECK_LIMIT = 250;

/** Empty accounts are only named, never judged, so at most this many get a market lookup. */
const NAME_LOOKUP_LIMIT = 250;

export const NOT_CONFIRMED =
  "Its top pool stopped trading, but Coroner couldn't check its other pools this time, so it won't bury it yet. Reload to check again.";

/** Optional extras: if they fail, the examination goes on without them and says so. */
async function optional<T>(p: Promise<T | null>, note: string, notes: string[]): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.warn("optional data skipped:", (e as Error).message.slice(0, 160));
    notes.push(note);
    return null;
  }
}

interface PoolCheck {
  /** Coins whose pools couldn't be read: never buried on the top pool's word alone. */
  unconfirmed: Set<string>;
  /** Of those, how many failed (rather than being skipped on purpose). */
  failed: number;
  checked: number;
  /** Coins found still trading in another pool. */
  revived: number;
  receipt: Receipt | null;
}

/**
 * CoinGecko's token-level last trade follows the token's top pool, which can be a dead side pool while
 * the coin still trades elsewhere. Every coin that would be dead only because of that figure has all its
 * pools read, and keeps the latest trade found.
 */
async function confirmLastTrades(markets: Map<string, TokenMarket>, now: number): Promise<PoolCheck> {
  const suspects = [...markets.values()]
    .filter((m) => deadOnlyByTradeAge(m, now))
    .sort((a, b) => (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0));
  const out: PoolCheck = { unconfirmed: new Set(), failed: 0, checked: 0, revived: 0, receipt: null };
  if (suspects.length === 0) return out;
  // The public API answers about ten calls a minute: far too slow to read pools coin by coin.
  const batch = cgMode() === "pro" ? suspects.slice(0, POOL_CHECK_LIMIT) : [];
  for (const m of suspects.slice(batch.length)) out.unconfirmed.add(m.mint);
  await Promise.all(
    batch.map(async (m) => {
      try {
        const pools = await getTokenPools(m.mint);
        out.checked++;
        if (!pools) return; // no pools on record: CoinGecko's figure stands
        out.receipt ??= pools.receipt;
        const latest = latestPoolTrade(pools.data);
        if (latest && m.lastTradeAt && Date.parse(latest) > Date.parse(m.lastTradeAt)) {
          m.lastTradeAt = latest;
          m.lastTradeFromPools = true;
          if (!deadOnlyByTradeAge(m, now)) out.revived++;
        }
      } catch (e) {
        console.warn("pool check failed:", m.mint, (e as Error).message.slice(0, 120));
        out.unconfirmed.add(m.mint);
        out.failed++;
      }
    }),
  );
  return out;
}

export async function autopsy(wallet: string, now = Date.now()): Promise<Autopsy> {
  const { accounts, receipt: accountsReceipt } = await getTokenAccounts(wallet);
  const priced = accounts.filter((a) => a.decimals > 0 && a.amountRaw !== "0" && !a.isNative);
  const mints = [...new Set(priced.map((a) => a.mint))];
  const pricedMints = new Set(mints);
  // Empty accounts are only looked up for their names, so a tag says "Tether USD", not "Unknown coin".
  const emptyMints = [
    ...new Set(accounts.filter((a) => a.decimals > 0 && a.amountRaw === "0" && !a.isNative && !pricedMints.has(a.mint)).map((a) => a.mint)),
  ].slice(0, NAME_LOOKUP_LIMIT);

  const notes: string[] = [];
  const [market, pnl, balances, top, names] = await Promise.all([
    getTokensMarket(mints),
    optional(getWalletPnl(wallet), PNL_FAILED, notes),
    optional(getWalletBalances(wallet), "CoinGecko's wallet balances didn't load this time, so values come from last traded prices.", notes),
    getTopSolanaCoins().catch(() => null),
    emptyMints.length > 0 ? getTokensMarket(emptyMints) : Promise.resolve(null),
  ]);
  const optionalFailed = notes.length > 0;

  // A coin whose market lookup failed is unchecked, not dead: leave it out entirely so it can
  // never be offered for burial by mistake.
  const unchecked = new Set(market.failed);
  if (mints.length > 0 && unchecked.size === mints.length) {
    throw new Error("CoinGecko didn't answer for any of this wallet's coins");
  }

  // Copycats: tokens CoinGecko doesn't list that use the symbol of one of Solana's top coins.
  if (top) for (const m of market.markets.values()) m.lookalike = lookalikeOf(m, top.data);

  const pools = await confirmLastTrades(market.markets, now);
  const checked = accounts
    .filter((a) => !unchecked.has(a.mint))
    .map((a) => (pools.unconfirmed.has(a.mint) && a.amountRaw !== "0" && !a.closeBlocker ? { ...a, closeBlocker: NOT_CONFIRMED } : a));

  // A coin missing from the trade history was never bought only if the whole history was read.
  const historyRead = pnl?.complete ?? false;
  const tradeHistory: TradeHistory =
    cgMode() !== "pro"
      ? { status: "off", coins: 0 }
      : notes.includes(PNL_FAILED)
        ? { status: "failed", coins: 0 }
        : !pnl
          ? { status: "none", coins: 0 }
          : { status: pnl.complete ? "read" : "partial", coins: pnl.tokensTraded };
  const holdings = sortHoldings(
    checked.map((a) =>
      buildHolding(
        a,
        market.markets.get(a.mint) ?? names?.markets.get(a.mint) ?? null,
        pnl?.trades.get(a.mint) ?? null,
        historyRead,
        balances?.byMint.get(a.mint)?.valueUsd ?? null,
        now,
      ),
    ),
  );

  const receipts: Record<string, Receipt> = { accounts: accountsReceipt };
  if (market.receipts[0]) receipts.market = market.receipts[0];
  if (pools.receipt) {
    receipts.pools = {
      ...pools.receipt,
      endpoint: `${pools.receipt.endpoint.replace(/tokens\/[^/]+\/pools/, "tokens/{mint}/pools")}, once for each of ${pools.checked} coins whose top pool had stopped trading`,
    };
  }
  if (top) receipts.topCoins = top.receipt;
  if (pnl?.receipts[0]) receipts.pnl = pnl.receipts[0];
  if (balances) receipts.balances = balances.receipt;
  if (names?.receipts[0]) receipts.names = { ...names.receipts[0], endpoint: `${names.receipts[0].endpoint}, for the names of empty accounts` };

  if (unchecked.size > 0) {
    notes.unshift(
      `${unchecked.size} coin${unchecked.size === 1 ? "" : "s"} couldn't be checked because CoinGecko was busy. ${unchecked.size === 1 ? "It is" : "They are"} left out of this examination and won't be offered for burial. Reload in a minute to include ${unchecked.size === 1 ? "it" : "them"}.`,
    );
  }
  if (pools.unconfirmed.size > 0 && cgMode() === "pro") {
    const n = pools.unconfirmed.size;
    notes.push(
      `${n} coin${n === 1 ? "" : "s"} stopped trading in ${n === 1 ? "its" : "their"} top pool, but Coroner couldn't check every other pool this time, so ${n === 1 ? "it isn't" : "they aren't"} offered for burial. Reload to check again.`,
    );
  }
  if (cgMode() === "public") {
    notes.push(
      "Running without a CoinGecko API key: trade history and PnL are hidden, and coins whose top pool stopped trading aren't checked pool by pool, so they aren't offered for burial.",
    );
  }

  return {
    wallet,
    examinedAt: new Date(now).toISOString(),
    mode: cgMode(),
    summary: summarize(holdings, pnl?.realizedUsd ?? null, historyRead, pnl?.unrecordedSoldUsd ?? null),
    tradeHistory,
    holdings,
    unchecked: unchecked.size,
    poolChecks: { checked: pools.checked, revived: pools.revived, unconfirmed: pools.unconfirmed.size },
    complete: unchecked.size === 0 && !optionalFailed && pools.failed === 0,
    receipts,
    notes,
  };
}
