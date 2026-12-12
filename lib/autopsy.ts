// Examines a whole wallet: reads its token accounts from Solana, prices them with CoinGecko,
// sorts the living from the dead, and works out what the dead really cost.

import { buildHolding, sortHoldings, summarize } from "./classify";
import { cgMode } from "./cg";
import { getTokensMarket, getWalletBalances, getWalletPnl } from "./market";
import { getTokenAccounts } from "./solana";
import type { Autopsy, Receipt } from "./types";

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

export async function autopsy(wallet: string, now = Date.now()): Promise<Autopsy> {
  const { accounts, receipt: accountsReceipt } = await getTokenAccounts(wallet);
  const priced = accounts.filter((a) => a.decimals > 0 && a.amountRaw !== "0" && !a.isNative);
  const mints = [...new Set(priced.map((a) => a.mint))];

  const notes: string[] = [];
  const [market, pnl, balances] = await Promise.all([
    getTokensMarket(mints),
    optional(
      getWalletPnl(wallet, new Set(mints)),
      "CoinGecko's trade history for this wallet didn't load this time, so what the coins cost is left out. Reload in a minute to include it.",
      notes,
    ),
    optional(getWalletBalances(wallet), "CoinGecko's wallet balances didn't load this time, so values come from last traded prices.", notes),
  ]);
  const optionalFailed = notes.length > 0;

  // A coin whose market lookup failed is unchecked, not dead: leave it out entirely so it can
  // never be offered for burial by mistake.
  const unchecked = new Set(market.failed);
  if (mints.length > 0 && unchecked.size === mints.length) {
    throw new Error("CoinGecko didn't answer for any of this wallet's coins");
  }
  const checked = accounts.filter((a) => !unchecked.has(a.mint));

  const pnlKnown = pnl !== null;
  const holdings = sortHoldings(
    checked.map((a) =>
      buildHolding(
        a,
        market.markets.get(a.mint) ?? null,
        pnl?.trades.get(a.mint) ?? null,
        pnlKnown,
        balances?.byMint.get(a.mint)?.valueUsd ?? null,
        now,
      ),
    ),
  );

  const receipts: Record<string, Receipt> = { accounts: accountsReceipt };
  if (market.receipts[0]) receipts.market = market.receipts[0];
  if (pnl?.receipts[0]) receipts.pnl = pnl.receipts[0];
  if (balances) receipts.balances = balances.receipt;

  if (unchecked.size > 0) {
    notes.unshift(
      `${unchecked.size} coin${unchecked.size === 1 ? "" : "s"} couldn't be checked because CoinGecko was busy. ${unchecked.size === 1 ? "It is" : "They are"} left out of this examination and won't be offered for burial. Reload in a minute to include ${unchecked.size === 1 ? "it" : "them"}.`,
    );
  }
  if (cgMode() === "public") notes.push("Running without a CoinGecko API key: trade history and PnL are hidden.");
  if (pnl && !pnl.complete) notes.push("This wallet traded more tokens than Coroner pages through, so some buy prices may be missing.");

  return {
    wallet,
    examinedAt: new Date(now).toISOString(),
    mode: cgMode(),
    summary: summarize(holdings, pnl?.realizedUsd ?? null, pnlKnown),
    holdings,
    unchecked: unchecked.size,
    complete: unchecked.size === 0 && !optionalFailed,
    receipts,
    notes,
  };
}
