// Real mainnet wallets for people who don't want to paste their own. Labels describe, never accuse.
// The first two bought a trending coin on 12 Dec 2026 and have trade histories CoinGecko can read in
// full, so their pages show the real result (found by scripts/find-samples.ts, measured in data/).

export interface Sample {
  address: string;
  label: string;
  note: string;
}

export const SAMPLES: Sample[] = [
  {
    address: "8kWqeufQi2GBwDafy7ck2wCVa8Ynbi9oBAE1QsF4wQkg",
    label: "A memecoin trader",
    note: "Bought one of Solana's trending coins on 12 Dec 2026. Most of the coins it still holds are dead.",
  },
  {
    address: "2jAuqCJn9xPpSrmCy27Wm3S2zrjPVKddHimB7jFiUbn7",
    label: "A wallet full of junk",
    note: "Also bought a trending coin on 12 Dec 2026. Most of its coins are dead, and CoinGecko has no record of it buying them.",
  },
  {
    address: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p",
    label: "CoinGecko's example wallet",
    note: "The wallet in CoinGecko's API docs. Most of its coins are dead, with no purchase on record.",
  },
];

/**
 * Coins whose certificates the home page shows. AutoFlow AI: $1.72M traded on its first and only day,
 * then $1.33 of liquidity left. Dead by liquidity, so a stray trade can't bring it back to life.
 */
export const SHOWCASE_MINTS: string[] = ["6wSeq7J1Ha8aCkNfyGyhD39dPVyRTHfjzD8fj898yFyy"];

/**
 * Real certificates the home page points to as examples of a cause. iCoin, held by "A wallet full of
 * junk": opened on PumpSwap on 30 Oct 2026, and $130,392 of its liquidity came out in one transaction
 * the next day. CoinGecko keeps liquidity events only from May 2026 and, on Solana, only for PumpSwap
 * pools, so this cause is rare: 1 of 82 dead coins in the three samples (12 Dec 2026).
 */
export const EXAMPLE_CERTIFICATES = {
  launchDayDump: "/c/6wSeq7J1Ha8aCkNfyGyhD39dPVyRTHfjzD8fj898yFyy",
  liquidityPulled: "/c/FaNJaR3ksWSaxJJ92B5MEkQC5HrtuiQWCa8c1uTTFvYm?w=2jAuqCJn9xPpSrmCy27Wm3S2zrjPVKddHimB7jFiUbn7",
};
