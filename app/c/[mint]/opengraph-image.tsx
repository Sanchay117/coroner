import { ImageResponse } from "next/og";
import { cachedCertificate } from "@/lib/cached";
import { certificateNumber } from "@/lib/certificate";
import { fmtDate } from "@/lib/classify";
import { allText, Card, ogFonts, type CardText } from "@/lib/og";
import { isAddress } from "@/lib/solana";

export const alt = "A Coroner death certificate for a Solana coin, written from CoinGecko data";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}...` : s;
}

export default async function Image({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const cert = isAddress(mint) ? await cachedCertificate(mint).catch(() => null) : null;

  const t: CardText = cert
    ? {
        label: `${cert.deceased ? "Certificate of death" : "No death to certify"} · No. ${certificateNumber(cert.mint)}`,
        title: clip(cert.name, 26),
        causeLabel: cert.deceased ? "Underlying cause" : "Finding",
        cause: clip(cert.cause.title, 34),
        facts: [
          cert.born.at ? `Born ${fmtDate(cert.born.at)}${cert.born.where ? `, ${cert.born.where}` : ""}` : null,
          cert.deceased && cert.died.at
            ? `Died ${fmtDate(cert.died.at)}`
            : cert.dying && cert.lastTrade.at
              ? `Last trade ${fmtDate(cert.lastTrade.at)}`
              : "Still trading",
          cert.livedDays !== null && cert.deceased ? `Lived ${cert.livedDays} days` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        stamp: cert.deceased ? "Deceased" : cert.dying ? "Dying" : "Alive",
        alive: !cert.deceased,
        footer: "Coroner · Data by CoinGecko API",
      }
    : {
        label: "Certificate of death",
        title: "Coroner",
        causeLabel: "Finds out",
        cause: "what killed your coins",
        facts: "For any Solana wallet",
        stamp: null,
        alive: false,
        footer: "Coroner · Data by CoinGecko API",
      };

  const text = allText(t);
  return new ImageResponse(<Card t={t} />, { ...size, fonts: await ogFonts(text.display, text.sans, text.mono) });
}
