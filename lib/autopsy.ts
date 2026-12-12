// Examines a whole wallet: reads its token accounts from Solana, prices them with CoinGecko,
// sorts the living from the dead, and works out what the dead really cost.

import { buildHolding, sortHoldings, summarize } from "./classify";
import { cgMode } from "./cg";
import { getTokensMarket, getWalletBalances, getWalletPnl } from "./market";
import { getTokenAccounts } from "./solana";
import type { Autopsy, Receipt } from "./types";

export async function autopsy(wallet: string, now = Date.now()): Promise<Autopsy> {
  const { accounts, receipt: accountsReceipt } = await getTokenAccounts(wallet);
  const priced = accounts.filter((a) => a.decimals > 0 && a.amountRaw !== "0" && !a.isNative);
  const mints = [...new Set(priced.map((a) => a.mint))];

  const [market, pnl, balances] = await Promise.all([
    getTokensMarket(mints),
    getWalletPnl(wallet, new Set(mints)),
    getWalletBalances(wallet),
  ]);

  const pnlKnown = pnl !== null;
  const holdings = sortHoldings(
    accounts.map((a) =>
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

  const notes: string[] = [];
  if (cgMode() === "public") notes.push("Running without a CoinGecko API key: trade history and PnL are hidden.");
  if (pnl && !pnl.complete) notes.push("This wallet traded more tokens than Coroner pages through, so some buy prices may be missing.");

  return {
    wallet,
    examinedAt: new Date(now).toISOString(),
    mode: cgMode(),
    summary: summarize(holdings, pnl?.realizedUsd ?? null, pnlKnown),
    holdings,
    receipts,
    notes,
  };
}
