# Measurements

All three files come from `scripts/measure.ts`, which runs the same examination as the site (`lib/autopsy.ts`) on each wallet, one at a time. Wallet addresses are public on Solana and listed in each file, so anyone can rerun it. The wallets keep trading, so a rerun gives slightly different numbers.

## measure-2026-12-12-pools.json (the one we quote)

Measured by us on 12 December 2026, 22:02 to 22:07 IST, with a CoinGecko API key, so it includes each wallet's trade history. Same 92 wallets as the earlier run below, examined again once Coroner checked every pool and CoinGecko's list of top coins.

**Which wallets:** found by `scripts/find-samples.ts` the same day. It took eight trending Solana pools on GeckoTerminal (Punch/SOL, BEAT/SOL, CALYPSO/ANT, PENGUIN/SOL, TWO/SOL, QEPE/WBTC, TA/SOL, PUNCH/STONK), collected the 618 wallets that bought in their recent trades, and checked the first 150. It kept the 92 with 5 to 400 token accounts whose whole trade history CoinGecko can return (3,000 coins or fewer). Left out: 17 with fewer than 5 accounts, 29 with more than 400, 9 with longer histories (usually bots), and 3 whose accounts couldn't be counted. These are active traders, so they hold more coins than a typical wallet.

**What was counted:**
- Coins held: token accounts with a balance, collectibles left out.
- Dead: no trade in any of its pools for 30 days, or under $100 of liquidity across all pools (the site's rules). Spam (dead, and either a copycat or never bought by this wallet) counts as dead.
- The pool check: CoinGecko's token-level last trade is its top pool's. Every coin that looked untraded for 30 days but still had $100 or more of liquidity was checked pool by pool (`/tokens/{mint}/pools`, which gives each pool's last trade).
- Copycats: a dead coin with the symbol of one of Solana's 100 largest coins on CoinGecko that CoinGecko doesn't list as that coin, or a name hiding invisible characters.
- Coins CoinGecko didn't answer for are left out, never counted as dead. There were none in this run.
- Reclaimable SOL: the deposits actually held by the accounts Coroner can close (dead, spam and empty), read from Solana.

**Results:**

| | |
|---|---|
| Wallets | 92 |
| Coins held | 1,649 |
| Dead | 558 (33.8% pooled; median wallet 5.8%) |
| Of those, bought by the wallet | 167 |
| Of those, spam | 391: 79 copycats (in 18 wallets) and 312 with no buy on record |
| Wallets with mostly dead coins | 15 of 92 |
| Coins checked pool by pool | 255; 63 had traded in another pool within 30 days, so they are not dead; none failed |
| Empty accounts | 4,184 |
| Accounts Coroner can close | 3,649, holding 5.8735 SOL |

**In profit?** Every wallet's whole trade history was read. SOL, stablecoins and staked SOL are left out of every line but the first.

| Counting | Wallets in profit |
|---|---|
| CoinGecko's wallet total | 92 of 92 |
| CoinGecko's per-coin realized figures | 60 |
| Profit on tokens with a recorded buy only (Coroner's "already sold" line) | 27 |
| That, plus the bought coins still held at what they could sell for, minus what they cost (Coroner's real result) | 25 |

- 2 wallets in profit on the coins they sold were down once the coins they still hold were counted. Across all 92, $3,776.84 had gone into coins that are now dead and still held.
- 84 of the 92 sold tokens they have no recorded buy for. Their cost is unknown (an airdrop, a transfer, or a buy that isn't on record), so Coroner leaves them out and says how much on the page. If they were cheap early buys, Coroner's lines understate profit; if they were free, the per-coin line is right.
- The wallet total is high mostly because swapping SOL for a coin counts as selling SOL, and SOL that came from an exchange has no recorded buy, so all of it counts as profit.

**Rerun it:**

```bash
pnpm tsx scripts/find-samples.ts wallets.txt 8 150 5 400
pnpm tsx scripts/measure.ts data/out.json @wallets.txt
pnpm tsx scripts/measure.ts data/out.json --retry-failed   # if the RPC refused any
```

## measure-2026-12-12-pro.json (earlier the same day, before the pool check)

Measured 18:14 to 18:19 IST on the same 92 wallets, when a coin's last trade was taken from its top pool alone and copycats were only names hiding invisible characters. It counted 617 of 1,649 coins dead (37.4%; median wallet 8%) and 3,680 closable accounts holding 5.9543 SOL. A blind test that evening found dead coins with large pools that were still trading elsewhere, which led to the pool check; the run above replaces this one.

## measure-2026-12-12-public.json (earlier, no key)

Measured on 12 December 2026, 17:20 to 17:30 IST, without a key, so no trade history. Twelve wallets: `scripts/find-samples.ts` took three trending pools (Punch/SOL, PENGUIN/SOL, CALYPSO/ANT), counted the token accounts of the first 60 buyers, and this file covers the 12 with the most accounts (40 to 400). They held 877 coins, 613 dead (69.9% pooled; median wallet 65.7%); 8 of 12 held mostly dead coins; 2,130 accounts Coroner can close held 3.1702 SOL. Three of the 12 turned out to have histories too long to read in full (5,011, 58,955 and 1,185,157 coins traded), so the runs above, with a larger sample, replaced this one.
