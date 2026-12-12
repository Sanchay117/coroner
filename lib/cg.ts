// CoinGecko API client. Every successful call returns its data with a Receipt (path, time, source),
// so each number Coroner shows can point at the call behind it. The API key never appears in a receipt.
//
// With COINGECKO_API_KEY set, calls go to the Pro API (Analyst plan). Without it (local development
// only), onchain calls fall back to GeckoTerminal's public API, CoinGecko's own onchain data with the
// same response shapes; Analyst-only endpoints then return null.

import type { Receipt } from "./types";

const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const PUBLIC_BASE = "https://api.geckoterminal.com/api/v2";

export type Mode = "pro" | "public";

/** The key, with stray spaces from pasting removed. Blank counts as no key. */
function apiKey(): string {
  return process.env.COINGECKO_API_KEY?.trim() ?? "";
}

export function cgMode(): Mode {
  return apiKey() ? "pro" : "public";
}

export class CgError extends Error {
  constructor(
    public status: number,
    public path: string,
    detail: string,
  ) {
    super(`CoinGecko ${status} on ${path}: ${detail}`);
  }
}

export interface Fetched<T> {
  data: T;
  receipt: Receipt;
}

// ---- small in-process cache and concurrency limiter ------------------------------------------

interface Entry {
  expires: number;
  value: Fetched<unknown> | null;
}
const cache = new Map<string, Entry>();
const MAX_ENTRIES = 5000;

function cacheGet(key: string): Entry | undefined {
  const e = cache.get(key);
  if (!e) return undefined;
  if (e.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return e;
}

function cacheSet(key: string, value: Fetched<unknown> | null, ttlSec: number) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { expires: Date.now() + ttlSec * 1000, value });
}

/** Runs at most `max` tasks at once, with at least `gapMs` between starts. */
function createLimiter(max: number, gapMs: number) {
  let active = 0;
  let lastStart = 0;
  const queue: (() => void)[] = [];
  const next = () => {
    if (active >= max || queue.length === 0) return;
    const wait = Math.max(0, lastStart + gapMs - Date.now());
    if (wait > 0) {
      setTimeout(next, wait);
      return;
    }
    active++;
    lastStart = Date.now();
    queue.shift()!();
  };
  return function run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      queue.push(() => {
        task()
          .then(resolve, reject)
          .finally(() => {
            active--;
            next();
          });
      });
      next();
    });
  };
}

// The Analyst plan allows 500 calls a minute; the public API answers about ten a minute in practice.
const proLimit = createLimiter(10, 0);
const publicLimit = createLimiter(1, 6000);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface GetOptions {
  /** Seconds to keep the answer in memory. */
  ttl: number;
  /** True for Analyst-plan endpoints that have no public equivalent. */
  proOnly?: boolean;
}

/**
 * GET a Pro API path such as `/onchain/networks/solana/tokens/multi/...`.
 * Returns null for 404 (unknown token) and for Analyst-only endpoints in public mode.
 */
export async function cgGet<T>(path: string, opts: GetOptions): Promise<Fetched<T> | null> {
  const mode = cgMode();
  if (mode === "public" && (opts.proOnly || !path.startsWith("/onchain/"))) return null;

  const url = mode === "pro" ? PRO_BASE + path : PUBLIC_BASE + path.replace(/^\/onchain/, "");
  const hit = cacheGet(url);
  if (hit) return hit.value as Fetched<T> | null;

  const headers: Record<string, string> =
    mode === "pro"
      ? { accept: "application/json", "x-cg-pro-api-key": apiKey() }
      : { accept: "application/json" };
  const limit = mode === "pro" ? proLimit : publicLimit;

  let lastDetail = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await limit(() => fetch(url, { headers, cache: "no-store" }));
    if (res.status === 404) {
      cacheSet(url, null, Math.min(opts.ttl, 600));
      return null;
    }
    if (res.status === 429 || res.status >= 500) {
      lastDetail = `${res.status} ${await res.text().catch(() => "")}`.slice(0, 200);
      await sleep((mode === "pro" ? 1500 : 12000) * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      throw new CgError(res.status, path, (await res.text().catch(() => "")).slice(0, 300));
    }
    const data = (await res.json()) as T;
    const value: Fetched<T> = {
      data,
      receipt: {
        endpoint: `GET ${mode === "pro" ? "/api/v3" + path : "/api/v2" + path.replace(/^\/onchain/, "")}`,
        fetchedAt: new Date().toISOString(),
        source: mode === "pro" ? "CoinGecko API" : "GeckoTerminal public API",
      },
    };
    cacheSet(url, value, opts.ttl);
    return value;
  }
  throw new CgError(429, path, `gave up after retries: ${lastDetail}`);
}

/** Numbers arrive as strings; turn them into numbers or null. */
export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}
