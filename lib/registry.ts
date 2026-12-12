// Shared by the burial builder (browser) and the Cemetery (server), without pulling web3.js into either.

/**
 * A read-only marker added to every burial. It owns nothing and signs nothing; it only lets anyone
 * list Coroner burials from Solana itself (getSignaturesForAddress), the way Solana Pay references work.
 */
export const REGISTRY = "CoronerCemetery1111111111111111111111111111";

export function memoText(n: number): string {
  return `Coroner buried ${n} dead coin${n === 1 ? "" : "s"}`;
}

/** At most this many burials fit in one transaction; a memo claiming more is not a real burial. */
export const MAX_PER_TX = 25;

/** Reads the count back out of a memo, as getSignaturesForAddress returns it ("[30] Coroner buried 12 dead coins"). */
export function countFromMemo(memo: string | null | undefined): number | null {
  const m = memo?.match(/Coroner buried (\d+) dead coins?/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= MAX_PER_TX ? n : null;
}
