// Browser-side Solana calls, all through Coroner's /api/rpc proxy (which allows a short list of
// read and send methods), so the page never needs an RPC key.

const RETRIES = 4;
const RATE_LIMITED = /rate.?limit|too many requests/i;

/** One Solana call. A rate-limit reply (free RPC plans allow about 10 calls a second) is retried a few times. */
export async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/rpc", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const body = (await res.json().catch(() => null)) as { result?: T; error?: { message: string } } | null;
    const limited = res.status === 429 || RATE_LIMITED.test(body?.error?.message ?? "");
    if (limited && attempt < RETRIES) {
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      continue;
    }
    if (!body) throw new Error(`Solana RPC returned ${res.status}`);
    if (body.error) throw new Error(body.error.message);
    return body.result as T;
  }
}

export async function latestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: number }> {
  const r = await rpcCall<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  return r.value;
}

export interface SimResult {
  err: unknown;
  logs: string[] | null;
  unitsConsumed?: number;
}

export async function simulate(base64: string): Promise<SimResult> {
  const r = await rpcCall<{ value: SimResult }>("simulateTransaction", [
    base64,
    { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" },
  ]);
  return r.value;
}

export async function sendRaw(base64: string): Promise<string> {
  return rpcCall<string>("sendTransaction", [base64, { encoding: "base64", skipPreflight: true, maxRetries: 0 }]);
}

export interface SigStatus {
  confirmationStatus?: "processed" | "confirmed" | "finalized";
  err: unknown;
}

export async function signatureStatuses(sigs: string[]): Promise<(SigStatus | null)[]> {
  const r = await rpcCall<{ value: (SigStatus | null)[] }>("getSignatureStatuses", [sigs, { searchTransactionHistory: false }]);
  return r.value;
}

export async function blockHeight(): Promise<number> {
  return rpcCall<number>("getBlockHeight", [{ commitment: "confirmed" }]);
}

interface ParsedTokenAccount {
  pubkey: string;
  account: { lamports: number; data: { parsed: { info: { tokenAmount: { amount: string }; state: string } } } };
}

/** Current balance and deposit of each token account the wallet owns, read fresh before a burial. */
export async function freshAccounts(owner: string): Promise<Map<string, { amountRaw: string; lamports: number; frozen: boolean }>> {
  const out = new Map<string, { amountRaw: string; lamports: number; frozen: boolean }>();
  for (const programId of ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]) {
    const r = await rpcCall<{ value: ParsedTokenAccount[] }>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }]);
    for (const a of r.value) {
      const info = a.account.data.parsed.info;
      out.set(a.pubkey, { amountRaw: info.tokenAmount.amount, lamports: a.account.lamports, frozen: info.state === "frozen" });
    }
  }
  return out;
}
