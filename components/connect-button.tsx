"use client";

// A wallet picker in Coroner's own style, instead of the adapter's default modal.

import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export function short(addr: string, n = 4): string {
  return `${addr.slice(0, n)}...${addr.slice(-n)}`;
}

export function ConnectButton({ className = "", label = "Connect wallet" }: { className?: string; label?: React.ReactNode }) {
  const { wallets, wallet, publicKey, connecting, select, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open && !menu) return;
    const close = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) {
        setOpen(false);
        setMenu(false);
      }
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), setMenu(false));
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open, menu]);

  const usable = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  if (publicKey) {
    const addr = publicKey.toBase58();
    return (
      <div className="relative" ref={panel}>
        <button type="button" className={`btn btn-line h-10 min-h-10 normal-case tracking-normal ${className}`} onClick={() => setMenu((m) => !m)} aria-expanded={menu}>
          {wallet?.adapter.icon && <img src={wallet.adapter.icon} alt="" width={18} height={18} />}
          <span className="font-mono text-[14px] font-bold">{short(addr)}</span>
        </button>
        {menu && (
          <div className="absolute right-0 z-50 mt-2 w-60 rounded-[4px] bg-sheet p-1.5 shadow-[0_0_0_1.5px_var(--color-ink),0_18px_40px_-18px_rgb(23_33_28/0.45)]">
            <Link href={`/w/${addr}`} className="block rounded-[3px] px-3 py-2.5 text-[14px] hover:bg-paper" onClick={() => setMenu(false)}>
              Examine my wallet
            </Link>
            <button
              type="button"
              className="block w-full rounded-[3px] px-3 py-2.5 text-left text-[14px] hover:bg-paper"
              onClick={() => {
                setMenu(false);
                void disconnect();
              }}
            >
              Disconnect
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={panel}>
      <button type="button" className={`btn btn-line h-10 min-h-10 ${className}`} onClick={() => setOpen((o) => !o)} disabled={connecting} aria-expanded={open}>
        {connecting ? "Connecting..." : label}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 rounded-[4px] bg-sheet p-3 shadow-[0_0_0_1.5px_var(--color-ink),0_18px_40px_-18px_rgb(23_33_28/0.45)]">
          <p className="label mb-2">Pick your wallet</p>
          {usable.length === 0 && (
            <p className="text-[14px] leading-snug text-ink-soft">
              No Solana wallet found in this browser. Install{" "}
              <a className="link" href="https://phantom.com/download" target="_blank" rel="noreferrer">
                Phantom
              </a>{" "}
              or{" "}
              <a className="link" href="https://solflare.com/download" target="_blank" rel="noreferrer">
                Solflare
              </a>
              , or open this page in your wallet app&apos;s browser. You can still examine any wallet without connecting.
            </p>
          )}
          <ul className="space-y-1">
            {usable.map((w) => (
              <li key={w.adapter.name}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-[3px] px-2.5 py-2.5 text-left text-[15px] hover:bg-paper"
                  onClick={() => {
                    select(w.adapter.name as WalletName);
                    setOpen(false);
                  }}
                >
                  {w.adapter.icon && <img src={w.adapter.icon} alt="" width={24} height={24} />}
                  <span>{w.adapter.name === "Mobile Wallet Adapter" ? "A wallet app on this device" : w.adapter.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-rule pt-2.5 text-[12.5px] leading-snug text-ink-faint">
            Connecting only shares your address. Coroner asks before every transaction and never holds your coins.
          </p>
        </div>
      )}
    </div>
  );
}
