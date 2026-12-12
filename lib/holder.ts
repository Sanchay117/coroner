// The manila band on a certificate opened from a wallet: how much of the coin that wallet holds,
// what it paid (from CoinGecko's wallet data) and what it could sell for today.

import type { HolderLine } from "@/components/certificate-view";
import type { Certificate } from "./certificate";
import { costHeld, sellable } from "./classify";
import { getWalletPnl } from "./market";
import { getTokenAccountsForMint } from "./solana";

export async function holderLine(wallet: string, cert: Certificate): Promise<HolderLine | null> {
  const accounts = await getTokenAccountsForMint(wallet, cert.mint);
  const held = accounts.filter((a) => a.amountRaw !== "0");
  if (held.length === 0) return null;
  const amount = held.reduce((s, a) => s + a.uiAmount, 0);
  const pnl = await getWalletPnl(wallet).catch(() => null);
  const trades = pnl?.trades.get(cert.mint) ?? null;
  const paid = held.reduce<number | null>((s, a) => {
    const c = costHeld(a, trades);
    return c === null ? s : (s ?? 0) + c;
  }, null);
  const value = cert.priceUsd !== null ? cert.priceUsd * amount : null;
  return {
    wallet,
    amount,
    symbol: cert.symbol,
    paidUsd: paid,
    avgBuyUsd: trades?.avgBuyUsd ?? null,
    sellableUsd: sellable(cert.deceased ? "dead" : cert.dying ? "dying" : "alive", value, cert.liquidityUsd),
    paidReceipt: paid !== null ? (pnl?.receipts[0] ?? null) : null,
  };
}
