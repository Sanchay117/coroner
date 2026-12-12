// Reads a wallet's SPL token accounts straight from Solana (server side).

import type { Receipt, TokenAccount } from "./types";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const NATIVE_MINT = "So11111111111111111111111111111111111111112";

export function rpcUrl(): string {
  return process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  let last = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(rpcUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
    });
    if (res.status === 429 || res.status >= 500) {
      last = `${res.status}`;
      await sleep(800 * (attempt + 1));
      continue;
    }
    const body = (await res.json()) as { result?: T; error?: { code: number; message: string } };
    if (body.error) throw new Error(`RPC ${method}: ${body.error.message}`);
    return body.result as T;
  }
  throw new Error(`RPC ${method} failed after retries (${last})`);
}

/** Base58 check for a 32-byte address, without pulling in web3.js on the server. */
export function isAddress(s: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

interface ParsedAccount {
  pubkey: string;
  account: {
    lamports: number;
    data: {
      program: string;
      parsed: {
        type: string;
        info: {
          mint: string;
          owner: string;
          state: "initialized" | "frozen" | "uninitialized";
          isNative: boolean;
          closeAuthority?: string;
          tokenAmount: { amount: string; decimals: number; uiAmountString: string };
          extensions?: { extension: string; state?: Record<string, unknown> }[];
        };
      };
    };
  };
}

function closeBlocker(info: ParsedAccount["account"]["data"]["parsed"]["info"], owner: string): string | null {
  if (info.state === "frozen") return "Frozen by the token's creator, so nothing can move, burn or close it.";
  if (info.isNative) return "This is wrapped SOL. Unwrap it in your wallet instead.";
  if (info.closeAuthority && info.closeAuthority !== owner) return "Another address controls closing this account.";
  for (const ext of info.extensions ?? []) {
    if (ext.extension === "transferFeeAmount") {
      const withheld = Number((ext.state as { withheldAmount?: number | string } | undefined)?.withheldAmount ?? 0);
      if (withheld > 0) return "It holds transfer fees that only the token's creator can collect.";
    }
    if (ext.extension === "confidentialTransferAccount") return "It uses confidential transfers, which Coroner does not handle.";
  }
  return null;
}

function toTokenAccount(a: ParsedAccount, program: TokenAccount["program"], owner: string): TokenAccount | null {
  const p = a.account.data.parsed;
  if (p?.type !== "account") return null;
  const info = p.info;
  const amt = info.tokenAmount;
  return {
    account: a.pubkey,
    mint: info.mint,
    program,
    amountRaw: amt.amount,
    decimals: amt.decimals,
    uiAmount: Number(amt.uiAmountString),
    lamports: a.account.lamports,
    frozen: info.state === "frozen",
    isNative: info.isNative || info.mint === NATIVE_MINT,
    closeBlocker: closeBlocker(info, owner),
  };
}

export async function getTokenAccounts(owner: string): Promise<{ accounts: TokenAccount[]; receipt: Receipt }> {
  const fetchedAt = new Date().toISOString();
  const [classic, t22] = await Promise.all(
    [TOKEN_PROGRAM, TOKEN_2022_PROGRAM].map((programId) =>
      rpc<{ value: ParsedAccount[] }>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    ),
  );
  const accounts: TokenAccount[] = [];
  for (const [list, program] of [
    [classic.value, "token"],
    [t22.value, "token-2022"],
  ] as const) {
    for (const a of list) {
      const t = toTokenAccount(a, program, owner);
      if (t) accounts.push(t);
    }
  }
  return {
    accounts,
    receipt: { endpoint: "getTokenAccountsByOwner (Token and Token-2022 programs)", fetchedAt, source: "Solana RPC" },
  };
}

/** The wallet's accounts for one coin (usually one), for the holder line on a certificate. */
export async function getTokenAccountsForMint(owner: string, mint: string): Promise<TokenAccount[]> {
  const r = await rpc<{ value: ParsedAccount[] }>("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
  return r.value
    .map((a) => toTokenAccount(a, a.account.data.program === "spl-token-2022" ? "token-2022" : "token", owner))
    .filter((t): t is TokenAccount => t !== null);
}

export interface SignatureInfo {
  signature: string;
  blockTime: number | null;
  err: unknown;
  memo: string | null;
  slot: number;
}

/** Recent transactions that mention an address, newest first (memo text included). */
export async function getSignatures(address: string, limit = 200): Promise<SignatureInfo[]> {
  return rpc<SignatureInfo[]>("getSignaturesForAddress", [address, { limit, commitment: "confirmed" }]);
}

interface TxBalances {
  meta: { err: unknown; preBalances: number[]; postBalances: number[] } | null;
}

/**
 * Lamports held by the accounts a transaction emptied: for a burial, exactly the deposits it
 * returned. The fee payer (index 0) is skipped. Deposits differ by account age since Solana began
 * cutting rent in September 2026, so this is read from the transaction, never estimated.
 */
export function emptiedLamports(tx: TxBalances | null): number | null {
  if (!tx?.meta || tx.meta.err) return null;
  const { preBalances: pre, postBalances: post } = tx.meta;
  let sum = 0;
  for (let i = 1; i < pre.length; i++) {
    if (pre[i] > 0 && post[i] === 0) sum += pre[i];
  }
  return sum;
}

export async function getTransactionBalances(signature: string): Promise<TxBalances | null> {
  return rpc<TxBalances | null>("getTransaction", [signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);
}
