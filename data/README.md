# Measurements

Both files come from `scripts/measure.ts`, which runs the same examination as the site (`lib/autopsy.ts`) on each wallet, one at a time. Wallet addresses are public on Solana and listed in each file, so anyone can rerun it. The wallets keep trading, so a rerun gives slightly different numbers.

## measure-2026-12-12-pro.json (the one we quote)

Measured by us on 12 December 2026, 18:14 to 18:19 IST, with a CoinGecko API key, so it includes each wallet's trade history.

**Which wallets:** found by `scripts/find-samples.ts` the same day. It took eight trending Solana pools on GeckoTerminal (Punch/SOL, BEAT/SOL, CALYPSO/ANT, PENGUIN/SOL, TWO/SOL, QEPE/WBTC, TA/SOL, PUNCH/STONK), collected the 618 wallets that bought in their recent trades, and checked the first 150. It kept the 92 with 5 to 400 token accounts whose whole trade history CoinGecko can return (3,000 coins or fewer). Left out: 17 with fewer than 5 accounts, 29 with more than 400, 9 with longer histories (usually bots), and 3 whose accounts couldn't be counted. These are active traders, so they hold more coins than a typical wallet.

**What was counted:**
- Coins held: token accounts with a balance, collectibles left out.
- Dead: no trade in 30 days, or under $100 of liquidity across all pools (the site's rules). Spam (dead, and either a copycat or never bought by this wallet) counts as dead.
- Coins CoinGecko didn't answer for are left out, never counted as dead. There were none in this run.
- Reclaimable SOL: the deposits actually held by the accounts Coroner can close (dead, spam and empty), read from Solana.

**Results:**

| | |
|---|---|
| Wallets | 92 (Solana's public RPC refused one; it was examined again a minute later) |
| Coins held | 1,649 |
| Dead | 617 (37.4% pooled; median wallet 8%) |
| Of those, bought by the wallet | 217 |
| Of those, spam | 400 |
| Wallets with mostly dead coins | 16 of 92 |
| Empty accounts | 4,143 |
| Accounts Coroner can close | 3,680, holding 5.9543 SOL |

**In profit?** Every wallet's whole trade history was read. SOL, stablecoins and staked SOL are left out of every line but the first.

| Counting | Wallets in profit |
|---|---|
| CoinGecko's wallet total | 92 of 92 |
| CoinGecko's per-coin realized figures | 60 |
| Profit on tokens with a recorded buy only (Coroner's "already sold" line) | 26 |
| That, plus the bought coins still held at what they could sell for, minus what they cost (Coroner's real result) | 24 |

- 3 wallets in profit on the coins they sold were down once the coins they still hold were counted. Across all 92, $4,367.72 had gone into coins that are now dead and still held.
- 84 of the 92 sold tokens they have no recorded buy for. Their cost is unknown (an airdrop, a transfer, or a buy that isn't on record), so Coroner leaves them out and says how much on the page. If they were cheap early buys, Coroner's lines understate profit; if they were free, the per-coin line is right.
- The wallet total is high mostly because swapping SOL for a coin counts as selling SOL, and SOL that came from an exchange has no recorded buy, so all of it counts as profit.

**Rerun it:**

```bash
pnpm tsx scripts/find-samples.ts wallets.txt 8 150 5 400
pnpm tsx scripts/measure.ts data/out.json @wallets.txt
pnpm tsx scripts/measure.ts data/out.json --retry-failed   # if the RPC refused any
```

## measure-2026-12-12-public.json (earlier, no key)

Measured on 12 December 2026, 17:20 to 17:30 IST, without a key, so no trade history. Twelve wallets: `scripts/find-samples.ts` took three trending pools (Punch/SOL, PENGUIN/SOL, CALYPSO/ANT), counted the token accounts of the first 60 buyers, and this file covers the 12 with the most accounts (40 to 400). They held 877 coins, 613 dead (69.9% pooled; median wallet 65.7%); 8 of 12 held mostly dead coins; 2,130 accounts Coroner can close held 3.1702 SOL. Three of the 12 turned out to have histories too long to read in full (5,011, 58,955 and 1,185,157 coins traded), so the run above, with a larger sample, replaced this one.
