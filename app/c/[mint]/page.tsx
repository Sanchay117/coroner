import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CertificateSkeleton, CertificateView } from "@/components/certificate-view";
import { ShareRow } from "@/components/share-row";
import { cachedCertificate } from "@/lib/cached";
import { fmtDate } from "@/lib/classify";
import { holderLine } from "@/lib/holder";
import { isAddress } from "@/lib/solana";

export const maxDuration = 60;

export async function generateMetadata({ params }: PageProps<"/c/[mint]">): Promise<Metadata> {
  await connection();
  const { mint } = await params;
  if (!isAddress(mint)) return { title: "Death certificate" };
  try {
    const c = await cachedCertificate(mint);
    const title = c.deceased
      ? `Death certificate: ${c.name} (${c.symbol})`
      : c.dying
        ? `${c.name} (${c.symbol}) is dying, not dead`
        : `${c.name} (${c.symbol}) is still alive`;
    const description = c.deceased
      ? `Underlying cause: ${c.cause.title}. Born ${fmtDate(c.born.at)}${c.born.where ? ` on ${c.born.where}` : ""}, last trade ${fmtDate(c.died.at)}. Written by Coroner from CoinGecko data.`
      : c.cause.detail;
    return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
  } catch {
    return { title: "Death certificate" };
  }
}

export default function CertificatePage({ params, searchParams }: PageProps<"/c/[mint]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-8 sm:px-6 sm:pt-12">
      <Suspense fallback={<CertificateSkeleton />}>
        <Certificate params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Certificate({ params, searchParams }: Pick<PageProps<"/c/[mint]">, "params" | "searchParams">) {
  await connection();
  const [{ mint }, query] = await Promise.all([params, searchParams]);
  const w = typeof query.w === "string" && isAddress(query.w) ? query.w : null;

  if (!isAddress(mint)) {
    return (
      <div className="sheet">
        <div className="sheet-frame">
          <div className="sheet-body p-6">
            <p className="label">Certificate</p>
            <h1 className="mt-2 font-display text-[32px] leading-tight">No coin has that address.</h1>
            <p className="mt-3 text-[16px] text-ink-soft">
              A coin&apos;s mint address is 32 to 44 letters and numbers.{" "}
              <Link className="link" href="/">
                Examine a wallet
              </Link>{" "}
              to find its coins instead.
            </p>
          </div>
        </div>
      </div>
    );
  }

  let cert;
  try {
    cert = await cachedCertificate(mint);
  } catch (e) {
    console.error("certificate failed", mint, e);
    return (
      <div className="sheet">
        <div className="sheet-frame">
          <div className="sheet-body p-6">
            <p className="label">Certificate</p>
            <h1 className="mt-2 font-display text-[32px] leading-tight">The records didn&apos;t arrive in time.</h1>
            <p className="mt-3 text-[16px] text-ink-soft">
              CoinGecko is busy right now.{" "}
              <Link className="link" href={`/c/${mint}${w ? `?w=${w}` : ""}`}>
                Try again
              </Link>{" "}
              in a minute.
            </p>
          </div>
        </div>
      </div>
    );
  }
  const holder = w ? await holderLine(w, cert).catch(() => null) : null;
  const shareText = cert.deceased
    ? `${cert.name} is dead. Underlying cause: ${cert.cause.title}. Death certificate written by Coroner from CoinGecko data:`
    : cert.dying
      ? `${cert.name} is dying, not dead yet, according to Coroner:`
      : `${cert.name} is still alive, according to Coroner:`;

  return (
    <>
      <nav className="mb-5 flex flex-wrap items-center justify-between gap-3 text-[14px]">
        {w ? (
          <Link className="link text-ink-soft" href={`/w/${w}`}>
            Back to the examination of {w.slice(0, 4)}...{w.slice(-4)}
          </Link>
        ) : (
          <Link className="link text-ink-soft" href="/">
            Examine a wallet
          </Link>
        )}
        <a className="link text-ink-soft" href={`https://www.geckoterminal.com/solana/tokens/${cert.mint}`} target="_blank" rel="noreferrer">
          This coin on GeckoTerminal
        </a>
      </nav>
      <CertificateView cert={cert} holder={holder} />
      <div className="mt-6">
        <ShareRow path={`/c/${cert.mint}`} text={shareText} />
      </div>
    </>
  );
}
