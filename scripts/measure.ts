// Measures, across real wallets, how many of the coins people still hold are dead, and how much SOL
// sits in accounts Coroner could close. With a CoinGecko key it also redoes "in profit" with dead
// coins counted at zero. Runs the same examination as the site, one wallet at a time.
//
//   pnpm tsx scripts/measure.ts <out.json> <wallet> [wallet...]

import { writeFileSync } from "node:fs";
import { autopsy } from "../lib/autopsy";
import { cgMode } from "../lib/cg";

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
  deadHeld?: number;
  dying?: number;
  alive?: number;
  frozen?: number;
  empty?: number;
  unchecked?: number;
  buryable?: number;
  reclaimableSol?: number;
  realizedUsd?: number | null;
  realResultUsd?: number | null;
  costDeadUsd?: number | null;
}

const median = (xs: number[]) => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const roundTenth = (x: number | null) => (x === null ? null : Math.round(x * 10) / 10);

async function main() {
  const [out, ...wallets] = process.argv.slice(2);
  if (!out || wallets.length === 0) throw new Error("usage: measure.ts <out.json> <wallet> [wallet...]");

  const rows: Row[] = [];
  for (const wallet of wallets) {
    const t0 = Date.now();
    try {
      const a = await autopsy(wallet);
      const c = a.summary.counts;
      const row: Row = {
        wallet,
        examinedAt: a.examinedAt,
        accounts: a.holdings.length,
        held: c.alive + c.dying + c.dead + c.spam + c.frozen,
        deadHeld: c.dead + c.spam,
        dying: c.dying,
        alive: c.alive,
        frozen: c.frozen,
        empty: c.empty,
        unchecked: a.unchecked,
        buryable: a.summary.buryableAccounts,
        reclaimableSol: a.summary.reclaimableLamports / 1e9,
        realizedUsd: a.summary.realizedUsd,
        realResultUsd: a.summary.realResultUsd,
        costDeadUsd: a.summary.costDeadUsd,
      };
      rows.push(row);
      console.log(
        `${wallet}  held ${row.held}  dead ${row.deadHeld} (${pct(row.deadHeld!, row.held!)}%)  empty ${row.empty}  unchecked ${row.unchecked}  ${row.reclaimableSol!.toFixed(4)} SOL  ${((Date.now() - t0) / 1000).toFixed(0)} s`,
      );
    } catch (e) {
      rows.push({ wallet, error: (e as Error).message.slice(0, 200) });
      console.log(`${wallet}  FAILED: ${(e as Error).message.slice(0, 120)}`);
    }
  }

  const ok = rows.filter((r) => !r.error);
  const sum = (k: keyof Row) => ok.reduce((s, r) => s + ((r[k] as number) ?? 0), 0);
  const withPnl = ok.filter((r) => r.realizedUsd != null && r.realResultUsd != null);
  const totals = {
    walletsExamined: ok.length,
    walletsFailed: rows.length - ok.length,
    coinsHeld: sum("held"),
    deadHeld: sum("deadHeld"),
    deadSharePooledPct: pct(sum("deadHeld"), sum("held")),
    deadShareMedianPct: roundTenth(median(ok.filter((r) => r.held! > 0).map((r) => pct(r.deadHeld!, r.held!)!))),
    walletsMostlyDead: ok.filter((r) => r.held! > 0 && r.deadHeld! / r.held! > 0.5).length,
    emptyAccounts: sum("empty"),
    uncheckedCoins: sum("unchecked"),
    buryableAccounts: sum("buryable"),
    reclaimableSol: Math.round(sum("reclaimableSol") * 1e4) / 1e4,
    // Only with a key: the "in profit" question, before and after counting dead coins.
    withPnl: withPnl.length,
    inProfitRealized: withPnl.filter((r) => r.realizedUsd! > 0).length,
    inProfitReal: withPnl.filter((r) => r.realResultUsd! > 0).length,
  };

  const result = {
    measuredAt: new Date().toISOString(),
    mode: cgMode(),
    method:
      "Each wallet examined with the same code as the site (lib/autopsy.ts). Held = token accounts with a balance, collectibles left out. Dead = no trade in 30 days or under $100 of liquidity (spam counted as dead). Coins CoinGecko didn't answer for are left out, never counted as dead.",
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
