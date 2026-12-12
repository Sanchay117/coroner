// The check every burial makes before asking for a signature, and the same check as a test anyone can
// run on any wallet: re-read each account on Solana, pack the transactions, and have Solana run each
// one without a signature. Browser side (it calls Coroner's /api/rpc proxy).

import type { PublicKey, Transaction } from "@solana/web3.js";
import { packBurials, type Burial, type BuryItem } from "./bury";
import { freshAccounts, latestBlockhash, simulate, type SimResult } from "./rpc-client";

export interface Skipped {
  account: string;
  reason: string;
  /** True when Solana itself refused the coin in a test run (not just closed or frozen since). */
  refused?: boolean;
}

export type BurialCheck =
  | { ok: true; burials: Burial[]; skipped: Skipped[]; blockhash: string; lastValidBlockHeight: number }
  | { ok: false; message: string; skipped: Skipped[] };

export function base64(tx: Transaction): string {
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}

/** Runs `fn` over the list a few at a time, keeping order. */
async function inChunks<T, R>(list: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += size) out.push(...(await Promise.all(list.slice(i, i + size).map(fn))));
  return out;
}

/** The program's own complaint, from the simulation logs, in a few words. */
function simReason(sim: SimResult): string {
  const line = (sim.logs ?? []).find((l) => /Error:|failed/i.test(l));
  return line ? line.replace(/^Program \w+ /, "").slice(0, 120) : JSON.stringify(sim.err);
}

const runAll = (burials: Burial[]) => inChunks(burials, 4, (b) => simulate(base64(b.tx)));

/**
 * Re-reads the accounts and has Solana run every burial transaction without a signature. A coin
 * Solana refuses on its own is left out, so one stubborn coin never blocks the rest. Throws
 * "InsufficientFundsForFee" when the wallet can't pay the network fee.
 */
export async function checkBurial(owner: PublicKey, items: BuryItem[]): Promise<BurialCheck> {
  // 1. Re-read every account: balances can change between the examination and now.
  const fresh = await freshAccounts(owner.toBase58());
  const skipped: Skipped[] = [];
  const ready: BuryItem[] = [];
  for (const it of items) {
    const now = fresh.get(it.account);
    if (!now) skipped.push({ account: it.account, reason: "Already closed." });
    else if (now.frozen) skipped.push({ account: it.account, reason: "Frozen by its creator." });
    else ready.push({ ...it, amountRaw: now.amountRaw, lamports: now.lamports });
  }
  if (!ready.length) return { ok: false, message: "None of these accounts can be buried any more. Refresh the examination.", skipped };

  // 2. Pack and run every transaction on Solana. If one fails, find the coins that fail on their
  //    own, leave them out, and run what is left again.
  const { blockhash, lastValidBlockHeight } = await latestBlockhash();
  let burials = packBurials(owner, ready, blockhash);
  const sims = await runAll(burials);
  const failed = burials.filter((_, i) => sims[i].err);
  if (failed.length) {
    const first = sims.find((s) => s.err)!;
    if (/InsufficientFunds|AccountNotFound/i.test(JSON.stringify(first.err))) throw new Error("InsufficientFundsForFee");
    const suspects = failed.flatMap((b) => b.items);
    const alone = await inChunks(suspects, 4, (it) => simulate(base64(packBurials(owner, [it], blockhash)[0].tx)));
    const bad = new Set(suspects.filter((_, i) => alone[i].err).map((it) => it.account));
    if (bad.size === 0) throw new Error(`A check before signing failed (${simReason(first)}). Nothing was sent. Try again with fewer coins ticked.`);
    suspects.forEach((it, i) => {
      if (bad.has(it.account)) skipped.push({ account: it.account, reason: `Solana refused it in a test run (${simReason(alone[i])}).`, refused: true });
    });
    const keep = ready.filter((it) => !bad.has(it.account));
    if (!keep.length) return { ok: false, message: "Solana refused every one of these coins in a test run. Nothing was sent.", skipped };
    burials = packBurials(owner, keep, blockhash);
    const again = (await runAll(burials)).find((s) => s.err);
    if (again) throw new Error(`A check before signing failed (${simReason(again)}). Nothing was sent. Try again with fewer coins ticked.`);
  }
  return { ok: true, burials, skipped, blockhash, lastValidBlockHeight };
}

export interface BurialTest {
  /** When Solana ran the transactions. */
  ranAt: string;
  /** Transactions that would succeed. */
  txs: number;
  /** Accounts they would close. */
  accounts: number;
  /** Deposits they would return, read fresh from Solana. */
  lamports: number;
  /** Coins Solana refused, which a burial would leave out. */
  refused: Skipped[];
  /** Accounts closed or frozen since the examination. */
  gone: Skipped[];
}

/**
 * The burial as a test for any wallet: the same transactions and the same check, run on Solana
 * without a signature. Nothing is signed or sent, so anyone can run it on any wallet.
 */
export async function testBurial(owner: PublicKey, items: BuryItem[]): Promise<BurialTest> {
  const ranAt = new Date().toISOString();
  const check = await checkBurial(owner, items);
  if (!check.ok) throw new Error(check.message);
  const kept = check.burials.flatMap((b) => b.items);
  return {
    ranAt,
    txs: check.burials.length,
    accounts: kept.length,
    lamports: kept.reduce((s, it) => s + it.lamports, 0),
    refused: check.skipped.filter((s) => s.refused),
    gone: check.skipped.filter((s) => !s.refused),
  };
}
