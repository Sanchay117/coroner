import { connection } from "next/server";
import { Suspense } from "react";
import { CertificateSkeleton, CertificateView } from "@/components/certificate-view";
import { DataByCoinGecko } from "@/components/site-chrome";
import { WalletForm } from "@/components/wallet-form";
import { cachedCertificate } from "@/lib/cached";
import { RULES } from "@/lib/classify";
import { EXAMPLE_CERTIFICATES, SAMPLES, SHOWCASE_MINTS } from "@/lib/samples";
import Link from "next/link";

async function Showcase() {
  await connection();
  const mint = SHOWCASE_MINTS[0];
  try {
    const cert = await cachedCertificate(mint);
    return (
      <div>
        <CertificateView cert={cert} compact />
        <p className="mt-3 text-[13px] text-ink-faint">
          A real certificate, written from CoinGecko data and refreshed every hour.{" "}
          <Link className="link text-ink-soft" href={`/c/${mint}`}>
            Read it in full
          </Link>
        </p>
      </div>
    );
  } catch {
    return <CertificateSkeleton compact />;
  }
}

const FACTS = [
  {
    figure: "11,564,909",
    text: "coins listed on GeckoTerminal died in 2025, by CoinGecko's count. Anyone who held one when it died still has it in their wallet.",
    source: "CoinGecko Research",
    href: "https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed",
  },
  {
    figure: "73.3%",
    text: "of pump.fun wallets were in profit in April 2026. That counts only coins people sold: CoinGecko notes that unsold coins which went to zero are left out.",
    source: "CoinGecko Research",
    href: "https://www.coingecko.com/research/publications/pump-fun-traders-are-making-a-comeback",
  },
  {
    figure: "0.00204 SOL",
    text: "sits as a refundable deposit in every token account opened before September 2026, dead coin or not. Newer ones hold less, since Solana began cutting rent. Closing an account gives its deposit back in full.",
    source: "Solana Foundation",
    href: "https://solana.com/upgrades/reduced-rent",
  },
];

export default function Home() {
  return (
    <>
      <section className="overflow-hidden">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 pb-10 pt-8 sm:px-6 lg:grid-cols-[1.2fr_1fr] lg:gap-12 lg:pt-12">
          <div>
            {/* The words settle in; the form never does, so the button never looks disabled on first paint. */}
            <div className="settle">
              <p className="label flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>For any Solana wallet</span>
                <span aria-hidden="true">·</span>
                <DataByCoinGecko className="normal-case tracking-normal" />
              </p>
              <h1 className="mt-4 font-display text-[42px] leading-[1.02] tracking-[-0.012em] sm:text-[56px] lg:text-[58px]">
                Find out what killed your coins.
                <span className="mt-3 block text-[28px] leading-[1.1] tracking-normal text-ink-soft sm:text-[34px]">Then bury them and get their SOL deposits back.</span>
              </h1>
              <p className="mt-5 max-w-[50ch] text-[17px] leading-relaxed text-ink-soft">
                Paste a wallet. Coroner checks every coin in it against CoinGecko, writes a death certificate for each dead one, and shows what they really cost you.
              </p>
            </div>
            <div className="mt-8">
              <WalletForm samples={SAMPLES} />
            </div>
          </div>
          <div className="lg:pt-6">
            <Suspense fallback={<CertificateSkeleton compact />}>
              <Showcase />
            </Suspense>
          </div>
        </div>
      </section>

      {/* Facts strip */}
      <section className="border-y border-rule bg-sheet/60">
        <div className="mx-auto grid max-w-6xl gap-px px-4 sm:grid-cols-3 sm:px-6">
          {FACTS.map((f) => (
            <div key={f.figure} className="py-7 sm:px-6 sm:first:pl-0 sm:last:pr-0">
              <p className="font-display text-[34px] leading-none">{f.figure}</p>
              <p className="mt-2.5 text-[14.5px] leading-relaxed text-ink-soft">{f.text}</p>
              <a className="link mt-2 inline-block text-[12.5px] text-ink-faint" href={f.href} target="_blank" rel="noreferrer">
                Source: {f.source}
              </a>
            </div>
          ))}
        </div>
      </section>

      {/* How an examination works */}
      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <p className="label">How an examination works</p>
        <h2 className="mt-3 max-w-[22ch] font-display text-[34px] leading-[1.08] sm:text-[44px]">Three findings, one approval.</h2>
        <ol className="mt-10 grid gap-10 sm:grid-cols-3">
          <li>
            <p className="font-mono text-[13px] text-ink-faint">1. The examination</p>
            <p className="mt-2 text-[16px] leading-relaxed">
              Coroner reads every token account in the wallet from Solana and asks CoinGecko about each coin: its last trade, its liquidity, and whether it ever left its launchpad.
            </p>
          </li>
          <li>
            <p className="font-mono text-[13px] text-ink-faint">2. The certificates</p>
            <p className="mt-2 text-[16px] leading-relaxed">
              Each dead coin gets a certificate: born, peaked, died, and the chain of causes, from{" "}
              <Link href={EXAMPLE_CERTIFICATES.launchDayDump} prefetch={false} className="link">
                a launch-day dump
              </Link>{" "}
              to{" "}
              <Link href={EXAMPLE_CERTIFICATES.liquidityPulled} prefetch={false} className="link">
                liquidity pulled in one transaction
              </Link>
              . Every line links to the call it came from.
            </p>
          </li>
          <li>
            <p className="font-mono text-[13px] text-ink-faint">3. The burial</p>
            <p className="mt-2 text-[16px] leading-relaxed">
              Tick the dead coins and approve once in your wallet. Coroner burns what is left of each and closes its account, and the SOL deposit each account holds comes back to you.
            </p>
          </li>
        </ol>
      </section>

      {/* The rules */}
      <section id="rules" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-20 sm:px-6">
        <div className="sheet">
          <div className="sheet-frame">
            <div className="sheet-body grid gap-0 sm:grid-cols-[1fr_1.4fr]">
              <div className="row px-5 py-6 sm:border-b-0 sm:border-r sm:border-rule">
                <p className="label">How Coroner decides</p>
                <p className="mt-2 font-display text-[28px] leading-tight">The rules, in full.</p>
                <p className="mt-3 text-[14.5px] leading-relaxed text-ink-soft">
                  No score, no black box. A coin&apos;s status comes from two numbers CoinGecko reports: when it last traded, and how much liquidity its pools hold.
                </p>
              </div>
              <dl className="divide-y divide-rule">
                <Rule term="Dead" stamp="text-ink">
                  No trade in any of its pools for {RULES.deadDays} days, or under ${RULES.deadLiquidityUsd} of liquidity left across all its pools. Coroner offers to bury these, but leaves one that traded in the last {RULES.dyingDays} days unticked.
                </Rule>
                <Rule term="Dying" stamp="text-dying">
                  Under ${RULES.dyingLiquidityUsd.toLocaleString("en-US")} of liquidity, or no trade in {RULES.dyingDays} days. Still sellable, a little. Never buried by default.
                </Rule>
                <Rule term="Copycat" stamp="text-stamp">
                  Dead, and looks like another coin: it uses the symbol of one of Solana&apos;s 100 largest coins on CoinGecko without being that coin, or its name hides invisible characters.
                </Rule>
                <Rule term="No buy on record" stamp="text-stamp">
                  Dead, and CoinGecko has no record of this wallet buying it: it came by transfer, by airdrop, or through a buy CoinGecko doesn&apos;t record.
                </Rule>
                <Rule term="Alive" stamp="text-alive">
                  Trading, with enough liquidity to sell. Coroner leaves it alone.
                </Rule>
              </dl>
            </div>
          </div>
        </div>
      </section>

      {/* Does and doesn't */}
      <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
        <p className="label">The honest version</p>
        <div className="mt-6 grid gap-10 sm:grid-cols-2">
          <div>
            <h3 className="font-display text-[26px]">What Coroner does</h3>
            <ul className="mt-4 space-y-4">
              <Claim title="Reads only public data.">Your address, CoinGecko&apos;s market data and Solana itself. No sign-up, no email.</Claim>
              <Claim title="Buries only what you tick.">Each burial burns the leftover coins and closes the account. Nothing else is touched.</Claim>
              <Claim title="Asks before every transaction.">Your wallet shows each one first. You can say no at any step.</Claim>
              <Claim title="Shows its work.">Every number on a certificate links to the CoinGecko call behind it, with the time it was fetched.</Claim>
            </ul>
          </div>
          <div>
            <h3 className="font-display text-[26px]">What it doesn&apos;t</h3>
            <ul className="mt-4 space-y-4">
              <Claim title="Hold your coins or SOL.">Nothing passes through Coroner. The deposit goes straight from the closed account to you.</Claim>
              <Claim title="Charge a fee.">The only cost is Solana&apos;s network fee, about 0.00001 SOL per transaction, paid from the SOL you get back.</Claim>
              <Claim title="Bring a coin back.">Burning is permanent. A coin that revives after burial is gone from your wallet for good.</Claim>
              <Claim title="Know every purchase.">
                What you paid comes from CoinGecko&apos;s wallet data. Coins bought where CoinGecko can&apos;t see show &quot;unknown&quot;, never a guess.
              </Claim>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

function Rule({ term, stamp, children }: { term: string; stamp: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] items-start gap-3 px-5 py-4">
      <dt>
        <span className={`stamp text-[12px] ${stamp}`}>{term}</span>
      </dt>
      <dd className="text-[14.5px] leading-relaxed">{children}</dd>
    </div>
  );
}

function Claim({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="border-l-2 border-rule-strong pl-4">
      <p className="text-[15.5px] font-bold">{title}</p>
      <p className="mt-0.5 text-[15px] leading-relaxed text-ink-soft">{children}</p>
    </li>
  );
}
