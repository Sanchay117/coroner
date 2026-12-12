// Cached versions of the examination and the certificate, for the site only (scripts and tests run
// outside Next.js and call the plain functions). They live in the remote cache, shared by every
// server instance, so the pages judges and first-time visitors open answer at once, and CoinGecko's
// rate limit is spent once per hour instead of once per visit.
//
// Only complete results are kept for long. If anything didn't load, the result is kept for a minute
// at most, so the next visit gets a fresh try instead of a stuck partial page. A complete result is
// refreshed in the background once it is older than `revalidate`; `expire` (a week) only matters
// if nobody opens the page for that long. The pages show when the data was fetched.
const WEEK = 604_800;

import { cacheLife } from "next/cache";
import { autopsy } from "./autopsy";
import { certificateFor } from "./certificate";
import { emptiedLamports, getTransactionBalances } from "./solana";

/** For the sample wallets only: a visitor's own wallet is always examined fresh (it may have just buried coins). */
export async function cachedSampleAutopsy(address: string) {
  "use cache: remote";
  const a = await autopsy(address);
  if (a.complete) {
    cacheLife({ stale: 300, revalidate: 900, expire: WEEK });
  } else {
    cacheLife("seconds");
  }
  return a;
}

/** The deposits one burial returned. A confirmed transaction never changes, so the answer is kept for good. */
export async function cachedBurialDeposits(signature: string) {
  "use cache: remote";
  const lamports = emptiedLamports(await getTransactionBalances(signature));
  if (lamports === null) {
    cacheLife("seconds"); // not found yet (just landed) or failed: look again soon
  } else {
    cacheLife("max");
  }
  return lamports;
}

/** Certificates describe coins that have stopped trading, so an hour between refreshes is plenty. */
export async function cachedCertificate(mint: string) {
  "use cache: remote";
  const c = await certificateFor(mint);
  if (c.complete) {
    cacheLife({ stale: 300, revalidate: 3_600, expire: WEEK });
  } else {
    cacheLife("seconds");
  }
  return c;
}
