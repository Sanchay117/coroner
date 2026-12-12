// Measures, across real wallets, how many of the coins people still hold are dead, and how much SOL
// sits in accounts Coroner could close. With a CoinGecko key it also asks "in profit?" three ways:
// CoinGecko's own wallet total, realized profit on coins (SOL and dollars left out), and the real
// result once the coins still held are counted at what they could sell for. Runs the same
// examination as the site, one wallet at a time.
//
//   pnpm tsx scripts/measure.ts <out.json> <wallet> [wallet...]
//   pnpm tsx scripts/measure.ts <out.json> @wallets.txt      (one wallet per line)

import { readFileSync, writeFileSync } from "node:fs";
import { autopsy } from "../lib/autopsy";
import { cgMode } from "../lib/cg";
import { getWalletPnl } from "../lib/market";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no local settings: public mode
}

interface Row {
  wallet: string;
  examinedAt?: string;
  error?: string;
  accounts?: number;
  /** Coins with a balance (collectibles left out). */
  held?: number;
  /** Dead or spam. */
  deadHeld?: number;
  /** Dead coins CoinGecko records this wallet buying. */
  deadBought?: number;
  /** Dead coins it never bought (airdrops) or copycats. */
  spam?: number;
  dying?: number;
  alive?: number;
  frozen?: number;
  empty?: number;
  unchecked?: number;
  buryable?: number;
  reclaimableSol?: number;
  /** How much of the trade history was read: read, partial, none, failed or off. */
  history?: string;
  coinsTraded?: number;
  /** CoinGecko's own wallet total, SOL and dollars included. */
  realizedAllUsd?: number | null;
  /** Realized on coins, SOL and dollars left out. */
  realizedUsd?: number | null;
  costHeldUsd?: number | null;
  costDeadUsd?: number | null;
  valueHeldUsd?: number;
  realResultUsd?: number | null;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const roundTenth = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);
const cents = (x: number | null | undefined) => (x == null ? null : Math.round(x * 100) / 100);

function walletsFrom(args: string[]): string[] {
  return args.flatMap((a) =>
    a.startsWith("@")
      ? readFileSync(a.slice(1), "utf8")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
      : [a],
  );
}

async function main() {
  const [out, ...rest] = process.argv.slice(2);
  const wallets = walletsFrom(rest);
  if (!out || wallets.length === 0) throw new Error("usage: measure.ts <out.json> <wallet|@file> [...]");

  const rows: Row[] = [];
  for (const wallet of wallets) {
    const t0 = Date.now();
    try {
      const a = await autopsy(wallet);
      // Same call the examination just made, served from the in-process cache: only for CoinGecko's own total.
      const pnl = a.tradeHistory.status === "read" || a.tradeHistory.status === "partial" ? await getWalletPnl(wallet).catch(() => null) : null;
      const c = a.summary.counts;
      const s = a.summary;
      const row: Row = {
        wallet,
        examinedAt: a.examinedAt,
        accounts: a.holdings.length,
        held: c.alive + c.dying + c.dead + c.spam + c.frozen,
        deadHeld: c.dead + c.spam,
        deadBought: a.holdings.filter((h) => h.status === "dead" && (h.trades?.buyCount ?? 0) > 0).length,
        spam: c.spam,
        dying: c.dying,
        alive: c.alive,
        frozen: c.frozen,
        empty: c.empty,
        unchecked: a.unchecked,
        buryable: s.buryableAccounts,
        reclaimableSol: s.reclaimableLamports / 1e9,
        history: a.tradeHistory.status,
        coinsTraded: a.tradeHistory.coins,
        realizedAllUsd: cents(pnl?.realizedAllUsd),
        realizedUsd: cents(s.realizedUsd),
        costHeldUsd: cents(s.costHeldUsd),
        costDeadUsd: cents(s.costDeadUsd),
        valueHeldUsd: cents(s.valueHeldUsd) ?? 0,
        realResultUsd: cents(s.realResultUsd),
      };
      rows.push(row);
      const money = row.realResultUsd == null ? "" : `  realized ${row.realizedUsd}  real ${row.realResultUsd}  (CoinGecko total ${row.realizedAllUsd})`;
      console.log(
        `${wallet}  held ${row.held}  dead ${row.deadHeld} (${pct(row.deadHeld!, row.held!)}%, ${row.deadBought} bought)  history ${row.history}/${row.coinsTraded}${money}  ${((Date.now() - t0) / 1000).toFixed(0)} s`,
      );
    } catch (e) {
      rows.push({ wallet, error: (e as Error).message.slice(0, 200) });
      console.log(`${wallet}  FAILED: ${(e as Error).message.slice(0, 120)}`);
    }
  }

  const ok = rows.filter((r) => !r.error);
  const sum = (rs: Row[], k: keyof Row) => rs.reduce((s, r) => s + ((r[k] as number) ?? 0), 0);
  const read = ok.filter((r) => r.history === "read" && r.realizedUsd != null && r.realResultUsd != null);
  const inProfitRealized = read.filter((r) => r.realizedUsd! > 0);
  const totals = {
    walletsExamined: ok.length,
    walletsFailed: rows.length - ok.length,
    coinsHeld: sum(ok, "held"),
    deadHeld: sum(ok, "deadHeld"),
    deadSharePooledPct: pct(sum(ok, "deadHeld"), sum(ok, "held")),
    deadShareMedianPct: roundTenth(median(ok.filter((r) => r.held! > 0).map((r) => pct(r.deadHeld!, r.held!)!))),
    walletsMostlyDead: ok.filter((r) => r.held! > 0 && r.deadHeld! / r.held! > 0.5).length,
    deadBought: sum(ok, "deadBought"),
    spam: sum(ok, "spam"),
    emptyAccounts: sum(ok, "empty"),
    uncheckedCoins: sum(ok, "unchecked"),
    buryableAccounts: sum(ok, "buryable"),
    reclaimableSol: Math.round(sum(ok, "reclaimableSol") * 1e4) / 1e4,
    // Only with a key, and only for wallets whose whole trade history was read.
    walletsHistoryRead: read.length,
    inProfitCoinGeckoTotal: read.filter((r) => (r.realizedAllUsd ?? 0) > 0).length,
    inProfitRealized: inProfitRealized.length,
    inProfitReal: read.filter((r) => r.realResultUsd! > 0).length,
    inProfitRealizedButDownReal: inProfitRealized.filter((r) => r.realResultUsd! <= 0).length,
    costDeadUsd: cents(sum(read, "costDeadUsd")),
  };

  const result = {
    measuredAt: new Date().toISOString(),
    mode: cgMode(),
    method:
      "Each wallet examined with the same code as the site (lib/autopsy.ts). Held = token accounts with a balance, collectibles left out. Dead = no trade in 30 days or under $100 of liquidity (spam counted as dead). Coins CoinGecko didn't answer for are left out, never counted as dead. Money lines only for wallets whose whole CoinGecko trade history was read (up to 3,000 coins): realized = CoinGecko's per-coin realized PnL summed, SOL, stablecoins and staked SOL left out; real = realized + what the coins still held could sell for (dead at zero, others capped at half their liquidity) - what was paid for them.",
    totals,
    rows,
  };
  writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log("\n" + JSON.stringify(totals, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
