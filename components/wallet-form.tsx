"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Sample } from "@/lib/samples";
import { LinkHint } from "./link-hint";

const BASE58 = /[1-9A-HJ-NP-Za-km-z]{32,44}/;

/** Accepts a bare address or a pasted explorer link (Solscan, Solana Explorer, Phantom). */
export function extractAddress(input: string): string | null {
  const s = input.trim();
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return s;
  const fromPath = s.match(/(?:account|address|wallet)\/([1-9A-HJ-NP-Za-km-z]{32,44})/);
  if (fromPath) return fromPath[1];
  const any = s.match(BASE58);
  return any ? any[0] : null;
}

export function WalletForm({ samples }: { samples: Sample[] }) {
  const router = useRouter();
  const { publicKey } = useWallet();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function go(addr: string) {
    setError(null);
    startTransition(() => router.push(`/w/${addr}`));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const addr = extractAddress(value);
    if (!addr) {
      setError("That doesn't look like a Solana address. They are 32 to 44 letters and numbers, like 7xKXtg2C...osgAsU.");
      return;
    }
    go(addr);
  }

  return (
    <div className="space-y-5">
      <form onSubmit={submit} className="space-y-2" noValidate>
        <label htmlFor="wallet" className="label block">
          Wallet address to examine
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="wallet"
            name="wallet"
            className="field"
            placeholder="Paste a Solana wallet address"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "wallet-error" : undefined}
          />
          <button type="submit" className="btn btn-ink min-h-[52px] sm:px-6" disabled={pending}>
            {pending ? "Examining..." : "Examine wallet"}
          </button>
        </div>
        {error && (
          <p id="wallet-error" role="alert" className="text-[14px] text-stamp">
            {error}
          </p>
        )}
        {publicKey && (
          <button type="button" className="link text-[14px] text-ink-soft" onClick={() => go(publicKey.toBase58())}>
            Or examine the wallet you connected ({publicKey.toBase58().slice(0, 4)}...{publicKey.toBase58().slice(-4)})
          </button>
        )}
      </form>

      {samples.length > 0 && (
        <div>
          <p className="label mb-2.5">No wallet handy? Open a real one</p>
          <ul className="flex flex-wrap gap-3">
            {samples.map((s) => (
              <li key={s.address}>
                {/* Prefetched, so the examination's loading page is already here when the tag is tapped. */}
                <Link href={`/w/${s.address}`} className="tag block w-[min(100%,300px)] origin-left hover:-rotate-2">
                  <span className="block font-mono text-[15px] font-bold leading-tight">
                    {s.label}
                    <LinkHint />
                  </span>
                  <span className="mt-1 block text-[12.5px] leading-snug text-ink-soft">{s.note}</span>
                  <span className="mt-1.5 block font-mono text-[12px] text-ink-faint">
                    {s.address.slice(0, 6)}...{s.address.slice(-6)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
