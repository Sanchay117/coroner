"use client";

// Wallet connection for the burial step. Wallets that follow the Wallet Standard (Phantom,
// Solflare, Backpack) are found automatically, and on Android the Mobile Wallet Adapter is added.
// All Solana calls from the browser go through /api/rpc, so no RPC key reaches the page.

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { useMemo, type ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  const endpoint = useMemo(
    () => (typeof window === "undefined" ? "https://api.mainnet-beta.solana.com" : `${window.location.origin}/api/rpc`),
    [],
  );
  return (
    <ConnectionProvider endpoint={endpoint} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        {children}
      </WalletProvider>
    </ConnectionProvider>
  );
}
