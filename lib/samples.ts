// Real mainnet wallets for people who don't want to paste their own. Labels describe, never accuse.

export interface Sample {
  address: string;
  label: string;
  note: string;
}

export const SAMPLES: Sample[] = [
  {
    address: "HZBmjtgG8MDownvB9wTLTRN2stjozUBwDaBUhUpybvrm",
    label: "A busy memecoin trader",
    note: "Bought one of Solana's trending coins on 12 Dec 2026. Holds about 260 coins.",
  },
  {
    address: "GoR7XyMDFeQ7qroca7ArLpw6axMUbnTxrruiMNs5BzEA",
    label: "Another active trader",
    note: "Also bought a trending coin on 12 Dec 2026. About 185 coins.",
  },
  {
    address: "J3k4T9XHhhAGrZ64ukcya19FApC8jf8xaTWwYJfjTR4p",
    label: "CoinGecko's example wallet",
    note: "The wallet in CoinGecko's API docs, full of copycat coins sent to it.",
  },
];

/** Coins whose certificates the home page shows. */
export const SHOWCASE_MINTS: string[] = ["APYBzNFtLpxvGERvU1iUU6VT72ns7fvnnTcnpoV5pump"];
