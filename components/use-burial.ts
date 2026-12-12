"use client";

// The burial, step by step: re-read the accounts, pack the transactions, check each one against
// Solana before asking for a signature, get one approval for all of them, then send and confirm.

import { useWallet } from "@solana/wallet-adapter-react";
import type { Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { useCallback, useState } from "react";
import { packBurials, type BuryItem } from "@/lib/bury";
import { blockHeight, freshAccounts, latestBlockhash, sendRaw, signatureStatuses, simulate, type SimResult } from "@/lib/rpc-client";

export type Stage = "idle" | "checking" | "signing" | "sending" | "done" | "failed";

export interface SentTx {
  signature: string;
  accounts: string[];
  lamports: number;
  status: "pending" | "confirmed" | "failed";
  error?: string;
}

export interface BurialState {
  stage: Stage;
  message: string | null;
  txCount: number;
  sent: SentTx[];
  skipped: { account: string; reason: string }[];
}

const IDLE: BurialState = { stage: "idle", message: null, txCount: 0, sent: [], skipped: [] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function explain(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/reject|cancel|denied|declined/i.test(msg)) return "You cancelled in your wallet. Nothing was sent.";
  if (/InsufficientFundsForFee|insufficient funds for fee|insufficient lamports/i.test(msg))
    return "Your wallet needs a tiny amount of SOL (about 0.0001) to pay the first network fee. The deposits that come back cover the rest.";
  return msg;
}

function base64(tx: Transaction): string {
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

export function useBurial() {
  const { publicKey, signAllTransactions, signTransaction } = useWallet();
  const [state, setState] = useState<BurialState>(IDLE);

  const reset = useCallback(() => setState(IDLE), []);

  const bury = useCallback(
    async (items: BuryItem[]) => {
      if (!publicKey) {
        setState({ ...IDLE, stage: "failed", message: "Connect your wallet first." });
        return;
      }
      const owner = publicKey.toBase58();
      try {
        // 1. Re-read every account: balances can change between the examination and now.
        setState({ ...IDLE, stage: "checking", message: "Checking each account on Solana..." });
        const fresh = await freshAccounts(owner);
        const skipped: BurialState["skipped"] = [];
        const ready: BuryItem[] = [];
        for (const it of items) {
          const now = fresh.get(it.account);
          if (!now) skipped.push({ account: it.account, reason: "Already closed." });
          else if (now.frozen) skipped.push({ account: it.account, reason: "Frozen by its creator." });
          else ready.push({ ...it, amountRaw: now.amountRaw, lamports: now.lamports });
        }
        if (!ready.length) {
          setState({ ...IDLE, stage: "failed", message: "None of the ticked accounts can be buried any more. Refresh the examination.", skipped });
          return;
        }

        // 2. Pack and check every transaction against Solana before asking for a signature.
        //    If one fails, find the coin that fails on its own and leave it out, so one stubborn
        //    coin never blocks the rest.
        const { blockhash, lastValidBlockHeight } = await latestBlockhash();
        let burials = packBurials(publicKey, ready, blockhash);
        const sims = await inChunks(burials, 4, (b) => simulate(base64(b.tx)));
        const failed = burials.filter((_, i) => sims[i].err);
        if (failed.length) {
          const first = sims.find((s) => s.err)!;
          if (/InsufficientFunds|AccountNotFound/i.test(JSON.stringify(first.err))) throw new Error("InsufficientFundsForFee");
          const suspects = failed.flatMap((b) => b.items);
          const alone = await inChunks(suspects, 4, (it) => simulate(base64(packBurials(publicKey, [it], blockhash)[0].tx)));
          const bad = new Set(suspects.filter((_, i) => alone[i].err).map((it) => it.account));
          if (bad.size === 0) throw new Error(`A check before signing failed (${JSON.stringify(first.err)}). Nothing was sent. Try again with fewer coins ticked.`);
          suspects.forEach((it, i) => {
            if (bad.has(it.account)) skipped.push({ account: it.account, reason: `Solana refused it in a test run (${simReason(alone[i])}).` });
          });
          const keep = ready.filter((it) => !bad.has(it.account));
          if (!keep.length) {
            setState({ ...IDLE, stage: "failed", message: "Solana refused every ticked coin in a test run. Nothing was sent.", skipped });
            return;
          }
          burials = packBurials(publicKey, keep, blockhash);
        }

        // 3. One approval for all of them.
        setState({ ...IDLE, stage: "signing", message: `Approve ${burials.length} transaction${burials.length === 1 ? "" : "s"} in your wallet.`, txCount: burials.length, skipped });
        let signed: Transaction[];
        if (signAllTransactions) signed = await signAllTransactions(burials.map((b) => b.tx));
        else if (signTransaction) {
          signed = [];
          for (const b of burials) signed.push(await signTransaction(b.tx));
        } else throw new Error("This wallet can't sign transactions here. Try Phantom or Solflare.");

        // 4. Send, then keep re-sending until Solana confirms or the blockhash expires.
        const sent: SentTx[] = signed.map((tx, i) => ({
          signature: bs58.encode(tx.signature!),
          accounts: burials[i].items.map((x) => x.account),
          lamports: burials[i].items.reduce((s, x) => s + x.lamports, 0),
          status: "pending",
        }));
        const raws = signed.map((tx) => tx.serialize().toString("base64"));
        setState({ stage: "sending", message: "Sending to Solana...", txCount: signed.length, sent, skipped });
        await Promise.all(raws.map((r) => sendRaw(r).catch(() => null)));

        const started = Date.now();
        let round = 0;
        while (sent.some((s) => s.status === "pending")) {
          await sleep(2000);
          round++;
          const pending = sent.filter((s) => s.status === "pending");
          const statuses = await signatureStatuses(pending.map((s) => s.signature)).catch(() => pending.map(() => null));
          pending.forEach((s, i) => {
            const st = statuses[i];
            if (!st) return;
            if (st.err) {
              s.status = "failed";
              s.error = JSON.stringify(st.err);
            } else if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") s.status = "confirmed";
          });
          setState({ stage: "sending", message: "Waiting for Solana to confirm...", txCount: signed.length, sent: [...sent], skipped });
          if (round % 2 === 0) {
            const still = sent.map((s, i) => (s.status === "pending" ? raws[i] : null)).filter(Boolean) as string[];
            await Promise.all(still.map((r) => sendRaw(r).catch(() => null)));
            const height = await blockHeight().catch(() => 0);
            if (height > lastValidBlockHeight || Date.now() - started > 90_000) {
              for (const s of sent) if (s.status === "pending") (s.status = "failed"), (s.error = "Expired before it landed. Nothing was buried in it; try again.");
            }
          }
        }
        const ok = sent.filter((s) => s.status === "confirmed");
        setState({
          stage: ok.length ? "done" : "failed",
          message: ok.length ? null : "No burial transaction landed. Nothing was buried; try again.",
          txCount: signed.length,
          sent: [...sent],
          skipped,
        });
      } catch (e) {
        setState((s) => ({ ...s, stage: "failed", message: explain(e) }));
      }
    },
    [publicKey, signAllTransactions, signTransaction],
  );

  return { state, bury, reset };
}
