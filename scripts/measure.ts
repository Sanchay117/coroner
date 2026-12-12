// Measures, across real wallets, how many of the coins people still hold are dead, and how much SOL
// sits in accounts Coroner could close. With a CoinGecko key it also asks "in profit?" four ways:
// CoinGecko's own wallet total; CoinGecko's per-coin figures with SOL and dollars left out; realized
// profit on only the tokens the wallet bought (Coroner's rule); and the real result once the bought
// coins still held are counted at what they could sell for. Runs the same examination as the site,
// one wallet at a time.
//
//   pnpm tsx scripts/measure.ts <out.json> <wallet> [wallet...]
//   pnpm tsx scripts/measure.ts <out.json> @wallets.txt      (one wallet per line)
//   pnpm tsx scripts/measure.ts <out.json> --retry-failed    (examine again the wallets that failed)

import "./env";
import { readFileSync, writeFileSync } from "node:fs";
import { autopsy } from "../lib/autopsy";
import { BASE_MINTS } from "../lib/base-mints";
import { cgMode } from "../lib/cg";
import { getWalletPnl } from "../lib/market";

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
  /** Of the spam: copycats (a top Solana coin's symbol without being it, or hidden characters). */
  copycats?: number;
  /** Of the spam: dead coins CoinGecko has no record of this wallet buying. */
  noBuy?: number;
  /** Coins whose top pool had stopped trading, checked pool by pool. */
  poolChecked?: number;
  /** Of those, coins another pool had traded within 30 days: not dead after all. */
  poolRevived?: number;
  /** Of those, coins whose pools couldn't be read: never offered for burial. */
  poolUnconfirmed?: number;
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
  /** CoinGecko's per-coin realized figures summed, SOL and dollars left out. */
  realizedReportedUsd?: number | null;
  /** Coroner's figure: realized on tokens the wallet bought, SOL and dollars left out. */
  realizedUsd?: number | null;
  /** What tokens sold with no recorded buy brought in: left out of realizedUsd, cost unknown. */
  unrecordedSoldUsd?: number | null;
  costHeldUsd?: number | null;
  costDeadUsd?: number | null;
  /** What every coin held could sell for. */
  valueHeldUsd?: number;
  /** What the bought coins held could sell for (the part the real result counts). */
  valueBoughtUsd?: number | null;
  realResultUsd?: number | null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

async function examine(wallet: string): Promise<Row> {
  const t0 = Date.now();
  try {
    const a = await autopsy(wallet);
    // Same call the examination just made, served from the in-process cache: only for CoinGecko's own total.
    const pnl = a.tradeHistory.status === "read" || a.tradeHistory.status === "partial" ? await getWalletPnl(wallet).catch(() => null) : null;
    let reported = 0;
    for (const t of pnl?.trades.values() ?? []) if (!BASE_MINTS.has(t.mint)) reported += t.reportedRealizedUsd ?? 0;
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
      copycats: a.holdings.filter((h) => h.status === "spam" && h.impostor).length,
      noBuy: a.holdings.filter((h) => h.status === "spam" && !h.impostor).length,
      poolChecked: a.poolChecks?.checked ?? 0,
      poolRevived: a.poolChecks?.revived ?? 0,
      poolUnconfirmed: a.poolChecks?.unconfirmed ?? 0,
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
      realizedReportedUsd: pnl?.complete ? cents(reported) : null,
      realizedUsd: cents(s.realizedUsd),
      unrecordedSoldUsd: cents(s.unrecordedSoldUsd),
      costHeldUsd: cents(s.costHeldUsd),
      costDeadUsd: cents(s.costDeadUsd),
      valueHeldUsd: cents(s.valueHeldUsd) ?? 0,
      valueBoughtUsd: cents(s.valueBoughtUsd),
      realResultUsd: cents(s.realResultUsd),
    };
    const money =
      row.realResultUsd == null ? "" : `  realized ${row.realizedUsd}  real ${row.realResultUsd}  (CoinGecko per coin ${row.realizedReportedUsd}, total ${row.realizedAllUsd})`;
    console.log(
      `${wallet}  held ${row.held}  dead ${row.deadHeld} (${pct(row.deadHeld!, row.held!)}%, ${row.deadBought} bought, ${row.copycats} copycats)  pools ${row.poolChecked}/${row.poolRevived} revived/${row.poolUnconfirmed} unconfirmed  history ${row.history}/${row.coinsTraded}${money}  ${((Date.now() - t0) / 1000).toFixed(0)} s`,
    );
    return row;
  } catch (e) {
    console.log(`${wallet}  FAILED: ${(e as Error).message.slice(0, 120)}`);
    return { wallet, error: (e as Error).message.slice(0, 200) };
  }
}

function totalsOf(rows: Row[]) {
  const ok = rows.filter((r) => !r.error);
  const sum = (rs: Row[], k: keyof Row) => rs.reduce((s, r) => s + ((r[k] as number) ?? 0), 0);
  const read = ok.filter((r) => r.history === "read" && r.realizedUsd != null && r.realResultUsd != null);
  const inProfitRealized = read.filter((r) => r.realizedUsd! > 0);
  return {
    walletsExamined: ok.length,
    walletsFailed: rows.length - ok.length,
    coinsHeld: sum(ok, "held"),
    deadHeld: sum(ok, "deadHeld"),
    deadSharePooledPct: pct(sum(ok, "deadHeld"), sum(ok, "held")),
    deadShareMedianPct: roundTenth(median(ok.filter((r) => r.held! > 0).map((r) => pct(r.deadHeld!, r.held!)!))),
    walletsMostlyDead: ok.filter((r) => r.held! > 0 && r.deadHeld! / r.held! > 0.5).length,
    deadBought: sum(ok, "deadBought"),
    spam: sum(ok, "spam"),
    copycats: sum(ok, "copycats"),
    noBuyOnRecord: sum(ok, "noBuy"),
    walletsWithCopycats: ok.filter((r) => (r.copycats ?? 0) > 0).length,
    poolChecked: sum(ok, "poolChecked"),
    poolRevived: sum(ok, "poolRevived"),
    poolUnconfirmed: sum(ok, "poolUnconfirmed"),
    emptyAccounts: sum(ok, "empty"),
    uncheckedCoins: sum(ok, "unchecked"),
    buryableAccounts: sum(ok, "buryable"),
    reclaimableSol: Math.round(sum(ok, "reclaimableSol") * 1e4) / 1e4,
    // Only with a key, and only for wallets whose whole trade history was read.
    walletsHistoryRead: read.length,
    inProfitCoinGeckoTotal: read.filter((r) => (r.realizedAllUsd ?? 0) > 0).length,
    inProfitCoinGeckoPerCoin: read.filter((r) => (r.realizedReportedUsd ?? 0) > 0).length,
    inProfitRealized: inProfitRealized.length,
    inProfitReal: read.filter((r) => r.realResultUsd! > 0).length,
    inProfitRealizedButDownReal: inProfitRealized.filter((r) => r.realResultUsd! <= 0).length,
    costDeadUsd: cents(sum(read, "costDeadUsd")),
    walletsWithUnrecordedSales: read.filter((r) => (r.unrecordedSoldUsd ?? 0) > 0.005).length,
  };
}

const METHOD =
  "Each wallet examined with the same code as the site (lib/autopsy.ts). Held = token accounts with a balance, collectibles left out. Dead = no trade in any of its pools for 30 days, or under $100 of liquidity (spam counted as dead). A coin whose top pool had stopped trading but kept $100 or more of liquidity is checked pool by pool (poolChecked); if another pool traded within 30 days it isn't dead (poolRevived); if its pools couldn't be read it stays dead but is never offered for burial (poolUnconfirmed). Spam = dead, and either a copycat (a top-100 Solana coin's symbol on CoinGecko without being that coin, or a name hiding invisible characters) or a coin CoinGecko has no record of the wallet buying. Coins CoinGecko didn't answer for are left out, never counted as dead. Money lines only for wallets whose whole CoinGecko trade history was read (up to 3,000 coins), with SOL, stablecoins and staked SOL left out. realizedAllUsd = CoinGecko's wallet total; realizedReportedUsd = CoinGecko's per-coin realized figures summed; realizedUsd = Coroner's figure, profit on only as many tokens as the wallet is recorded buying, at CoinGecko's average buy and sell prices; unrecordedSoldUsd = what tokens sold beyond those bought brought in (cost unknown, so left out of realizedUsd and shown separately); real = realizedUsd + what the bought tokens still held could sell for (dead at zero, others capped at half their liquidity) - what was paid for them.";

function save(out: string, result: { totals: ReturnType<typeof totalsOf> } & Record<string, unknown>) {
  writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log("\n" + JSON.stringify(result.totals, null, 2));
}

async function main() {
  const [out, ...rest] = process.argv.slice(2);

  // Examine again only the wallets that failed last time (usually a busy RPC), keeping the rest.
  if (out && rest[0] === "--retry-failed") {
    const prev = JSON.parse(readFileSync(out, "utf8")) as { rows: Row[] } & Record<string, unknown>;
    const rows = prev.rows;
    const retried: string[] = [];
    for (const [i, r] of rows.entries()) {
      if (!r.error) continue;
      if (retried.length > 0) await sleep(1_000);
      rows[i] = await examine(r.wallet);
      retried.push(r.wallet);
    }
    save(out, { ...prev, retriedAt: new Date().toISOString(), retried, totals: totalsOf(rows), rows });
    return;
  }

  const wallets = walletsFrom(rest);
  if (!out || wallets.length === 0) throw new Error("usage: measure.ts <out.json> <wallet|@file> [...]  or  measure.ts <out.json> --retry-failed");
  const rows: Row[] = [];
  for (const [i, wallet] of wallets.entries()) {
    if (i > 0) await sleep(1_000); // the free Solana RPC refuses bursts of account reads
    rows.push(await examine(wallet));
  }
  save(out, { measuredAt: new Date().toISOString(), mode: cgMode(), method: METHOD, totals: totalsOf(rows), rows });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
