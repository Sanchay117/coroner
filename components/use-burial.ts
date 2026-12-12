"use client";

// The burial, step by step: re-read the accounts, pack the transactions, check each one against
// Solana before asking for a signature, get one approval for all of them, then send and confirm.

import { useWallet } from "@solana/wallet-adapter-react";
import type { Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { useCallback, useState } from "react";
import { checkBurial } from "@/lib/burial-check";
import type { BuryItem } from "@/lib/bury";
import { blockHeight, sendRaw, signatureStatuses } from "@/lib/rpc-client";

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

/** Free RPC plans accept about one send a second (Helius Free: exactly one), so sends are spaced. */
const SEND_GAP_MS = 1_100;

async function sendPaced(raws: string[], onSend?: (i: number) => void): Promise<void> {
  for (let i = 0; i < raws.length; i++) {
    if (i > 0) await sleep(SEND_GAP_MS);
    onSend?.(i);
    await sendRaw(raws[i]).catch(() => null);
  }
}

function explain(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/reject|cancel|denied|declined/i.test(msg)) return "You cancelled in your wallet. Nothing was sent.";
  if (/InsufficientFundsForFee|insufficient funds for fee|insufficient lamports/i.test(msg))
    return "Your wallet needs a tiny amount of SOL (about 0.0001) to pay the first network fee. The deposits that come back cover the rest.";
  return msg;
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
      try {
        // 1 and 2. Re-read every account, pack the transactions and have Solana run each one
        //    before asking for a signature (lib/burial-check.ts).
        setState({ ...IDLE, stage: "checking", message: "Checking each account on Solana..." });
        const check = await checkBurial(publicKey, items);
        if (!check.ok) {
          setState({ ...IDLE, stage: "failed", message: check.message, skipped: check.skipped });
          return;
        }
        const { burials, skipped, lastValidBlockHeight } = check;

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
        await sendPaced(raws, (i) =>
          setState({ stage: "sending", message: raws.length > 1 ? `Sending ${i + 1} of ${raws.length} to Solana...` : "Sending to Solana...", txCount: signed.length, sent, skipped }),
        );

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
            await sendPaced(still);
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
