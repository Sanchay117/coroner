import Link from "next/link";
import { ConnectButton } from "./connect-button";
import { Wordmark } from "./marks";

export const REPO_URL = "https://github.com/Sanchay117/coroner";

export function SiteHeader() {
  return (
    <header className="border-b border-rule">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" aria-label="Coroner home">
          <Wordmark />
        </Link>
        <nav className="flex items-center gap-3 sm:gap-6">
          <Link href="/cemetery" className="text-[14px] font-semibold text-ink-soft hover:text-ink">
            Cemetery
          </Link>
          <ConnectButton
            className="px-3 sm:px-[1.15rem]"
            label={
              <>
                <span className="sm:hidden">Connect</span>
                <span className="hidden sm:inline">Connect wallet</span>
              </>
            }
          />
        </nav>
      </div>
    </header>
  );
}

/** CoinGecko's attribution, shown wherever its data appears. */
export function DataByCoinGecko({ className = "" }: { className?: string }) {
  return (
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer" className={`inline-flex items-center gap-1.5 text-ink-soft hover:text-ink ${className}`}>
      <CoinGeckoGlyph />
      <span>
        Data by <span className="font-semibold">CoinGecko API</span>
      </span>
    </a>
  );
}

function CoinGeckoGlyph() {
  // A simple gecko-green disc, not CoinGecko's logo artwork.
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <circle cx="7" cy="7" r="6.2" fill="#8dc63f" stroke="#17211c" strokeWidth="1.1" />
      <circle cx="8.6" cy="5.4" r="1.4" fill="#f8f9f3" stroke="#17211c" strokeWidth="0.9" />
    </svg>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-rule bg-paper-deep/60">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-[14px] sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6">
        <div className="space-y-3">
          <Wordmark />
          <p className="max-w-sm leading-relaxed text-ink-soft">
            Finds the dead coins in a Solana wallet, says what killed each one, and returns the SOL their accounts hold.
          </p>
          <DataByCoinGecko className="text-[13px]" />
        </div>
        <div className="space-y-2">
          <p className="label">Coroner</p>
          <ul className="space-y-1.5">
            <li>
              <Link className="link" href="/">
                Examine a wallet
              </Link>
            </li>
            <li>
              <Link className="link" href="/cemetery">
                The Cemetery
              </Link>
            </li>
            <li>
              <Link className="link" href="/#rules">
                How Coroner decides
              </Link>
            </li>
          </ul>
        </div>
        <div className="space-y-2">
          <p className="label">Source</p>
          <ul className="space-y-1.5">
            <li>
              <a className="link" href={REPO_URL} target="_blank" rel="noreferrer">
                Code on GitHub
              </a>
            </li>
            <li>
              <a className="link" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
                CoinGecko API
              </a>
            </li>
            <li>
              <a className="link" href="https://solscan.io" target="_blank" rel="noreferrer">
                Solana mainnet (Solscan)
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-rule">
        <p className="mx-auto max-w-6xl px-4 py-4 text-[12.5px] leading-relaxed text-ink-faint sm:px-6">
          Not financial or tax advice. Burning a coin is permanent, so Coroner only offers it for dead coins, and never ticks one that traded this week. The certificate layout follows the
          WHO international form of medical certificate of cause of death.
        </p>
      </div>
    </footer>
  );
}
