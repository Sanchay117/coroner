# Measurements

## measure-2026-12-12-public.json

Measured by us on 12 December 2026, 17:20 to 17:30 IST, with `scripts/measure.ts`, which runs the same examination as the site (`lib/autopsy.ts`) on each wallet.

**Which wallets:** found by `scripts/find-samples.ts` on 12 December 2026. It took the three trending Solana pools on GeckoTerminal that day (Punch/SOL, PENGUIN/SOL, CALYPSO/ANT), collected the wallets that bought in their recent trades, counted the token accounts of the first 60, and kept the 14 with 40 to 400 accounts. This file covers the 12 with the most accounts. They are active traders, so they hold more coins than a typical wallet. Wallet addresses are public on Solana and listed in the file so anyone can rerun it.

**What was counted:**
- Coins held: token accounts with a balance, collectibles left out.
- Dead: no trade in 30 days, or under $100 of liquidity across all pools (the site's rules, spam included).
- Coins CoinGecko didn't answer for are left out, never counted as dead. There were none in this run.
- Reclaimable SOL: the deposits actually held by the accounts Coroner can close (dead, spam and empty), read from Solana.

**Results:**

| | |
|---|---|
| Wallets | 12 (none failed) |
| Coins held | 877 |
| Dead | 613 (69.9% pooled; median wallet 65.7%) |
| Wallets with mostly dead coins | 8 of 12 |
| Empty accounts | 1,519 |
| Accounts Coroner can close | 2,130, holding 3.1702 SOL |

This run used CoinGecko's public onchain API (no key), so it has no trade history. With a key, the same script also counts how many wallets look in profit by realized PnL but are down once dead coins are counted.

**Rerun it:**

```bash
pnpm tsx scripts/measure.ts data/out.json <wallet> [wallet...]
```
