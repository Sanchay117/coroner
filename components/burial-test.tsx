"use client";

// Lets anyone have Solana run a wallet's burial without a signature: the same transactions and the
// same check a real burial makes before asking the owner to approve. Nothing is signed or sent.

import { PublicKey } from "@solana/web3.js";
import { useState } from "react";
import { testBurial, type BurialTest } from "@/lib/burial-check";
import type { BuryItem } from "@/lib/bury";
import { fmtSol } from "@/lib/classify";

type TestState = { stage: "idle" } | { stage: "running" } | { stage: "done"; r: BurialTest } | { stage: "failed"; message: string };

function explainTest(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/InsufficientFundsForFee|insufficient funds for fee|insufficient lamports/i.test(msg))
    return "Solana refused the test because this wallet has no SOL for the network fee. Its owner would need about 0.0001 SOL first.";
  if (/failed to fetch|network|RPC returned/i.test(msg)) return "Couldn't reach Solana just now. Try again in a moment.";
  return msg;
}

const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

export function BurialTestBox({ wallet, items }: { wallet: string; items: () => BuryItem[] }) {
  const [test, setTest] = useState<TestState>({ stage: "idle" });

  async function run() {
    setTest({ stage: "running" });
    try {
      setTest({ stage: "done", r: await testBurial(new PublicKey(wallet), items()) });
    } catch (e) {
      setTest({ stage: "failed", message: explainTest(e) });
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" className="btn btn-line w-full" onClick={run} disabled={test.stage === "running"}>
        {test.stage === "running" ? "Testing on Solana..." : test.stage === "idle" ? "Test this burial on Solana" : "Test again"}
      </button>
      {test.stage === "done" ? (
        <TestResult r={test.r} />
      ) : test.stage === "failed" ? (
        <p className="text-[13.5px] leading-snug text-stamp" role="status">
          {test.message}
        </p>
      ) : (
        <p className="text-[12.5px] leading-snug text-ink-faint">No wallet needed: Solana runs the exact transactions without a signature. Nothing is sent.</p>
      )}
    </div>
  );
}

function TestResult({ r }: { r: BurialTest }) {
  const lead = r.txs === 1 ? "The transaction would succeed" : r.refused.length === 0 ? `All ${r.txs.toLocaleString("en-US")} transactions would succeed` : `${r.txs.toLocaleString("en-US")} transactions would succeed`;
  return (
    <div className="rounded-[3px] bg-paper px-3 py-2.5 text-[13.5px] leading-snug" role="status">
      <p>
        <span className="font-semibold">{lead}</span>, closing {plural(r.accounts, "account")} and returning {fmtSol(r.lamports)} SOL in deposits.
        {r.refused.length > 0 && ` Solana refused ${plural(r.refused.length, "coin")}, which the burial would leave out.`}
        {r.gone.length > 0 && ` ${plural(r.gone.length, "account")} changed since the examination and would be skipped.`}
      </p>
      <p className="mt-1 font-mono text-[11.5px] text-ink-faint">
        <span className="whitespace-nowrap">Run on Solana at {r.ranAt.slice(11, 19)} UTC</span> · <span className="whitespace-nowrap">nothing signed or sent</span>
      </p>
    </div>
  );
}
