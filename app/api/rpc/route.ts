// A narrow Solana RPC proxy for the browser: it keeps the RPC key on the server and only passes the
// handful of methods a burial needs, so it can't be used as a free general-purpose endpoint.

import { rpcUrl } from "@/lib/solana";

const ALLOWED = new Set([
  "getLatestBlockhash",
  "isBlockhashValid",
  "getBlockHeight",
  "getSlot",
  "getBalance",
  "getAccountInfo",
  "getMultipleAccounts",
  "getTokenAccountsByOwner",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "getRecentPrioritizationFees",
  "simulateTransaction",
  "sendTransaction",
  "getSignatureStatuses",
  "getGenesisHash",
  "getVersion",
]);

const MAX_BYTES = 64_000;
const MAX_BATCH = 10;

function fail(id: unknown, code: number, message: string, status: number) {
  return Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status });
}

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BYTES) return fail(null, -32600, "Request too large", 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(null, -32700, "Parse error", 400);
  }
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > MAX_BATCH) return fail(null, -32600, "Invalid batch size", 400);
  for (const c of calls) {
    const call = c as { id?: unknown; method?: unknown } | null;
    if (!call || typeof call.method !== "string" || !ALLOWED.has(call.method)) {
      return fail(call?.id, -32601, `Coroner's RPC proxy does not allow ${String(call?.method ?? "this call")}`, 403);
    }
  }

  const upstream = await fetch(rpcUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: text,
    cache: "no-store",
  }).catch(() => null);
  if (!upstream) return fail(null, -32603, "Solana RPC unreachable", 502);
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/json", "cache-control": "no-store" },
  });
}
