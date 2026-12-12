import type { Metadata, Viewport } from "next";
import { Courier_Prime, Gloock, Public_Sans } from "next/font/google";
import { Providers } from "@/components/providers";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import "./globals.css";

const gloock = Gloock({ weight: "400", subsets: ["latin"], variable: "--font-gloock", display: "swap" });
const publicSans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const courierPrime = Courier_Prime({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-courier-prime", display: "swap" });

/** The site's public address, for share links and preview images. Blank or malformed settings are skipped. */
function siteUrl(): URL {
  const candidates = [process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL];
  for (const raw of candidates) {
    const v = raw?.trim();
    if (!v) continue;
    try {
      return new URL(/^https?:\/\//.test(v) ? v : `https://${v}`);
    } catch {
      // try the next one
    }
  }
  return new URL("http://localhost:3000");
}

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  title: { default: "Coroner: find out what killed your coins", template: "%s | Coroner" },
  description:
    "Paste a Solana wallet. Coroner checks every coin against CoinGecko, writes a death certificate for each dead one, shows what they really cost you, and returns the SOL their accounts hold.",
  openGraph: { type: "website", siteName: "Coroner" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#edf0e8",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${gloock.variable} ${publicSans.variable} ${courierPrime.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <Providers>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
