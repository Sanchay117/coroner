import { ImageResponse } from "next/og";
import { allText, Card, ogFonts, type CardText } from "@/lib/og";

export const alt = "Coroner: find out what killed your coins, then bury them and get their SOL deposits back";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const t: CardText = {
    label: "Coroner · for any Solana wallet",
    title: "Find out what killed your coins.",
    causeLabel: "Then",
    // One line only: the card has room for about 33 characters here before it runs into the facts line.
    cause: "bury them for their SOL deposits",
    facts: "A death certificate for every dead coin",
    stamp: "Deceased",
    alive: false,
    footer: "Data by CoinGecko API",
  };
  const text = allText(t);
  return new ImageResponse(<Card t={t} />, { ...size, fonts: await ogFonts(text.display, text.sans, text.mono) });
}
