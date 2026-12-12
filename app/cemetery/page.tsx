import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { cachedBurialDeposits } from "@/lib/cached";
import { fmtSol } from "@/lib/classify";
import { countFromMemo, REGISTRY } from "@/lib/registry";
import { SAMPLES } from "@/lib/samples";
import { getSignatures } from "@/lib/solana";

export const metadata: Metadata = {
  title: "The Cemetery",
  description: "Every coin buried with Coroner, read live from Solana.",
};

/** Runs `fn` over `items`, a few at a time, to stay gentle with a public RPC. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export default function CemeteryPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14">
      <p className="label">The Cemetery</p>
      <h1 className="mt-3 max-w-[20ch] font-display text-[40px] leading-[1.04] sm:text-[56px]">The register of burials.</h1>
      <p className="mt-4 max-w-[62ch] text-[16.5px] leading-relaxed text-ink-soft">
        Every burial made with Coroner carries a read-only marker address. This page lists every transaction that carries it, straight from Solana, so nobody has to
        take Coroner&apos;s word for any of it.
      </p>
      <p className="mt-3 font-mono text-[12.5px] text-ink-faint">
        Marker:{" "}
        <a className="link break-all" href={`https://solscan.io/account/${REGISTRY}`} target="_blank" rel="noreferrer">
          {REGISTRY}
        </a>
      </p>
      <Suspense fallback={<RegisterSkeleton />}>
        <Register />
      </Suspense>
    </div>
  );
}

async function Register() {
  await connection();
  let sigs;
  try {
    sigs = await getSignatures(REGISTRY, 1000);
  } catch (e) {
    console.error("cemetery read failed", e);
    return (
      <p className="mt-10 rounded-[3px] border border-dashed border-rule-strong px-4 py-3 text-[15px] text-ink-soft">
        Solana didn&apos;t answer just now, so the register can&apos;t be read.{" "}
        <Link className="link" href="/cemetery">
          Try again
        </Link>
        .
      </p>
    );
  }
  const burials = sigs
    .filter((s) => !s.err)
    .map((s) => ({ ...s, count: countFromMemo(s.memo) }))
    .filter((b): b is typeof b & { count: number } => b.count !== null);

  const coins = burials.reduce((s, b) => s + b.count, 0);
  // Exact deposits, read from each transaction (they differ by account age since Solana cut rent).
  const deposits = await mapLimit(burials, 4, (b) => cachedBurialDeposits(b.signature).catch(() => null));
  const returned = deposits.reduce<number>((s, d) => s + (d ?? 0), 0);
  const unread = deposits.filter((d) => d === null).length;

  if (burials.length === 0) {
    return (
      <div className="mt-10 sheet">
        <div className="sheet-frame">
          <div className="sheet-body p-6">
            <p className="font-display text-[28px] leading-tight">The register is open. No burials yet.</p>
            <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-soft">
              A burial shows up here about a minute after it lands on Solana.{" "}
              <Link className="link text-ink" href="/">
                Examine your wallet
              </Link>{" "}
              to make the first.
            </p>
            <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-ink-soft">
              No junk coins of your own? Open{" "}
              <Link className="link text-ink" href={`/w/${SAMPLES[0].address}`}>
                a sample wallet
              </Link>{" "}
              and press <strong className="font-semibold text-ink">Test this burial on Solana</strong>: Solana runs the exact transactions without a signature, and nothing is sent.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <dl className="mt-10 grid gap-px overflow-hidden rounded-[3px] border border-rule bg-rule sm:grid-cols-3">
        <Stat term="Burials" value={burials.length.toLocaleString("en-US")} />
        <Stat term="Dead coins buried" value={coins.toLocaleString("en-US")} />
        <Stat term={unread ? `Deposits returned (${unread} not read yet)` : "Deposits returned"} value={`${fmtSol(returned)} SOL`} />
      </dl>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left">
          <thead>
            <tr className="border-b border-ink">
              <th className="label py-2 pr-4 font-bold">Entry</th>
              <th className="label py-2 pr-4 font-bold">Buried (UTC)</th>
              <th className="label py-2 pr-4 text-right font-bold">Coins</th>
              <th className="label py-2 pr-4 text-right font-bold">Deposits returned</th>
              <th className="label py-2 font-bold">Record</th>
            </tr>
          </thead>
          <tbody className="font-mono text-[14px]">
            {burials.map((b, i) => (
              <tr key={b.signature} className="border-b border-rule">
                <td className="py-2.5 pr-4 text-ink-faint">{String(burials.length - i).padStart(4, "0")}</td>
                <td className="py-2.5 pr-4">{b.blockTime ? new Date(b.blockTime * 1000).toISOString().slice(0, 16).replace("T", " ") : "pending"}</td>
                <td className="py-2.5 pr-4 text-right">{b.count}</td>
                <td className="py-2.5 pr-4 text-right">{deposits[i] === null ? "not read yet" : `${fmtSol(deposits[i])} SOL`}</td>
                <td className="py-2.5">
                  <a className="link font-sans text-[13px]" href={`https://solscan.io/tx/${b.signature}`} target="_blank" rel="noreferrer">
                    {b.signature.slice(0, 8)}...
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-[12.5px] text-ink-faint">
        Read with getSignaturesForAddress on the marker, newest first. Failed transactions are left out. Deposits are read from each transaction: the SOL held by the
        accounts it closed.
      </p>
    </>
  );
}

function Stat({ term, value }: { term: string; value: string }) {
  return (
    <div className="bg-sheet px-5 py-5">
      <dt className="label">{term}</dt>
      <dd className="mt-1.5 font-display text-[34px] leading-none">{value}</dd>
    </div>
  );
}

function RegisterSkeleton() {
  return (
    <div className="mt-10 space-y-3" aria-busy="true">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="skeleton h-20" />
        <div className="skeleton h-20" />
        <div className="skeleton h-20" />
      </div>
      <div className="skeleton h-10" />
      <div className="skeleton h-10" />
      <p className="font-mono text-[13px] text-ink-faint">Reading the register from Solana...</p>
    </div>
  );
}
