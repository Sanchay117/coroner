import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AutopsyView } from "@/components/autopsy-view";
import { autopsy } from "@/lib/autopsy";
import { cachedSampleAutopsy } from "@/lib/cached";
import { getSolPriceUsd } from "@/lib/market";
import { SAMPLES } from "@/lib/samples";
import { isAddress } from "@/lib/solana";

const SAMPLE_WALLETS = new Set(SAMPLES.map((s) => s.address));

// Big wallets on a cold cache can take a while on the first visit.
export const maxDuration = 60;

export async function generateMetadata({ params }: PageProps<"/w/[address]">): Promise<Metadata> {
  const { address } = await params;
  const who = isAddress(address) ? `${address.slice(0, 4)}...${address.slice(-4)}` : "a wallet";
  return {
    title: `Examination of ${who}`,
    description: "Which coins in this Solana wallet are dead, what killed each one, and how much SOL their accounts still hold.",
    robots: { index: false },
  };
}

export default function ExaminationPage({ params }: PageProps<"/w/[address]">) {
  return (
    <Suspense fallback={<ExaminationSkeleton />}>
      <Examination params={params} />
    </Suspense>
  );
}

async function Examination({ params }: { params: PageProps<"/w/[address]">["params"] }) {
  // Every examination reads live chain and market data, so it always runs at request time.
  await connection();
  const { address } = await params;
  if (!isAddress(address)) {
    return (
      <Notice title="That isn't a Solana wallet address.">
        Solana addresses are 32 to 44 letters and numbers, without 0, O, I or l. Check for a missing character and{" "}
        <Link className="link" href="/">
          try again
        </Link>
        .
      </Notice>
    );
  }
  let result;
  try {
    const examine = SAMPLE_WALLETS.has(address) ? cachedSampleAutopsy(address) : autopsy(address);
    const [a, sol] = await Promise.all([examine, getSolPriceUsd()]);
    result = { a, sol };
  } catch (e) {
    console.error("examination failed", address, e);
    return (
      <Notice title="The examination couldn't finish.">
        Solana or CoinGecko didn&apos;t answer in time, which happens when they are busy. Nothing was changed in the wallet.{" "}
        <Link className="link" href={`/w/${address}`}>
          Try again
        </Link>{" "}
        in a minute.
      </Notice>
    );
  }
  return <AutopsyView autopsy={result.a} solPriceUsd={result.sol} />;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-16 sm:px-6">
      <div className="sheet">
        <div className="sheet-frame">
          <div className="sheet-body p-6">
            <p className="label">Examination</p>
            <h1 className="mt-2 font-display text-[32px] leading-tight">{title}</h1>
            <p className="mt-3 text-[16px] leading-relaxed text-ink-soft">{children}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

const STEPS = [
  "Reading every token account in the wallet from Solana",
  "Asking CoinGecko when each coin last traded and how much liquidity it has left",
  "Sorting the living from the dead, and pricing what is left",
];

function ExaminationSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 sm:pt-12" aria-busy="true">
      <p className="label">Examination under way</p>
      <h1 className="mt-3 font-display text-[38px] leading-[1.05] sm:text-[54px]">Examining the wallet...</h1>
      <ol className="mt-6 max-w-[60ch] space-y-2.5">
        {STEPS.map((s, i) => (
          <li key={s} className="flex gap-3 text-[15.5px] leading-snug text-ink-soft">
            <span className="mt-1.5 inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-stamp" style={{ animationDelay: `${i * 0.3}s` }} />
            {s}
          </li>
        ))}
      </ol>
      <p className="mt-4 font-mono text-[13px] text-ink-faint">A wallet with hundreds of coins takes up to a minute the first time.</p>
      <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="tag tag-dim">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton mt-2 h-3 w-40" />
            <div className="skeleton mt-3 h-3 w-48" />
          </li>
        ))}
      </ul>
    </div>
  );
}
