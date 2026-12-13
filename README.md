# Coroner

**Find out what killed your Solana coins, then bury them and get their SOL deposits back.**

Try it, no sign-up: [coroner-six.vercel.app](https://coroner-six.vercel.app) · Video (2:35): [youtu.be/98wLiPx65OI](https://youtu.be/98wLiPx65OI) · Code: this repo · Track: Consumer Apps, Long Tail (CoinGecko API x Superteam)

[![The Coroner demo film, 2:35: a real wallet's dead coins, iCoin's death certificate, and a burial Solana tests without a signature](docs/video.jpg)](https://youtu.be/98wLiPx65OI)

On 12 December 2026, a Solana trader bought one of that day's trending coins. Their wallet still held 74 coins, and 56 of them were dead: no trade in any of their pools for 30 days, or under $100 of liquidity left. Three were TRUMP copycats. The wallet shows each one as "$0.00" and says nothing else. Across 92 traders who bought a trending coin that day, 558 of the 1,649 coins they held were dead, 79 of them copycats ([data and method](data/)).

CoinGecko found 73.3% of pump.fun wallets in profit in April 2026, and notes that unsold coins which went to zero are left out ([source](https://www.coingecko.com/research/publications/pump-fun-traders-are-making-a-comeback)). Coroner counts them.

1. **Paste any Solana wallet**, or open a sample. Coroner checks every coin against CoinGecko and sorts it into alive, dying or dead, by when any of its pools last traded and how much liquidity is left. Dead coins that borrow the symbol of one of Solana's top coins without being it are flagged as copycats.
2. **Open a dead coin** to read its death certificate, laid out like the WHO cause-of-death form: born, peaked, died, and the chain of causes, each line linked to the CoinGecko call behind it.
3. **Connect, tick the dead coins and approve once.** Coroner burns what is left and closes each account, so the SOL deposit it holds comes back. Each burial is listed in a public Cemetery read from Solana.

Coroner never holds your coins or SOL. It tests every transaction on Solana before you sign, and never offers a coin it couldn't check in full: before calling a quiet coin dead, it checks that none of its pools has traded in 30 days. A dead coin that traded in the last week is never ticked for you.

**Proof you can run:** on any examination, **Test this burial on Solana** has Solana run the exact burial transactions without a signature. For CoinGecko's own example wallet on 12 Dec 2026: 8 of 8 transactions succeed, closing 80 accounts and returning 0.1633 SOL. Across the 92 traders, 3,649 accounts Coroner can close hold 5.87 SOL.

### For judges: try it in 60 seconds

1. Open the live link. No sign-up, no wallet needed to look.
2. Tap **A memecoin trader** under the wallet box: most of its coins are dead, and the real result sits next to the profit on coins it sold.
3. Tap a dead coin's name (or **Death certificate** on its tag), then tap a small receipt number to see the exact CoinGecko call and when it was made. The **Copycats** group shows coins that use the symbol of one of Solana's top coins without being it, such as three TRUMPs that aren't the TRUMP coin CoinGecko lists.
4. Press **Test this burial on Solana**: Solana runs the exact transactions without a signature and shows what would come back. Tap a tag's eyelet to leave it out and test again. To bury for real, connect a wallet that holds junk coins, tick them, press **Bury**, approve once.

## Why

11,564,909 coins listed on GeckoTerminal died in 2025 ([source](https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed)), and anyone who held one when it died still has it. Each one sits in its own token account with a refundable SOL deposit: 0.00204 SOL for accounts opened before September 2026, less for newer ones since Solana began cutting rent in steps ([source](https://solana.com/upgrades/reduced-rent)). Closing the account returns the deposit in full.

Wallets show dead coins as worth "$0.00" and say nothing else, and rent-reclaim tools close whatever you tick. Coroner tells the holder which coins are dead, why they died and what they cost, then gets the deposits back.

## How it works

1. **The examination.** Coroner reads every token account in the wallet from Solana and asks CoinGecko about each coin: when it last traded, how much liquidity its pools hold, whether it ever left its launchpad, and which coin CoinGecko lists it as. CoinGecko's last-trade time follows a coin's top pool, so a coin whose top pool has gone quiet is checked pool by pool before it counts as dead. Plain rules sort each coin into alive, dying or dead, and set apart dead copycats and dead coins with no buy on record (shown on the site in full).
2. **The certificates.** Each dead coin gets a certificate laid out like the WHO international form of medical certificate of cause of death: Part I is the chain of events that killed it, most immediate first, each with the interval before death (a honeypot nobody could sell, a copycat, liquidity pulled, a dump or a pump and dump, never leaving its launchpad, fading away); Part II lists other conditions (mint authority kept, top 10 wallets holding most of the supply, a low GeckoTerminal score). A pulse trace draws its daily trading volume and goes flat at the last trade. A coin that still trades gets no certificate: it is stamped Dying or Alive instead.
3. **The burial.** Tick the dead coins, approve once. Coroner burns what is left of each and closes its account. Every burial is tested on Solana before the wallet is asked to sign, and lands in the public Cemetery.

## How CoinGecko API is used

The product cannot exist without it: only CoinGecko's onchain data keeps dead pools, inactive tokens and their full price history, which is exactly what a death certificate needs.

| Endpoint | What Coroner does with it |
|---|---|
| `GET /onchain/networks/solana/tokens/multi/{mints}?include=top_pools&include_inactive_source=true` | Last trade time, liquidity, price, launchpad status (graduated or not) and the CoinGecko coin a token is listed as, for up to 50 coins per call. This is the first dead or alive verdict. |
| `GET /onchain/wallets/{wallet}/pnl?networks=solana&per_page=300` | Average buy price and realized profit per coin: what the wallet paid for the coins it still holds, and the "real result" next to realized PnL. The first page gives `total_tokens`; a history of up to 3,000 coins is then read in full, the remaining pages in parallel. |
| `GET /onchain/wallets/{wallet}/balances?networks=solana` | Current value of each holding. |
| `GET /onchain/networks/solana/tokens/{mint}/pools?include_inactive_source=true` | Every pool's last trade: a coin isn't called dead while any pool still trades (the token-level time follows one top pool). Also the date and place of birth: the coin's first pool and its DEX. |
| `GET /coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=100` | Solana's 100 largest coins: a token with one's symbol that CoinGecko doesn't list as that coin is a copycat. |
| `GET /onchain/networks/solana/tokens/{mint}/ohlcv/day?include_inactive_source=true` | Daily candles over the coin's whole life: peak price, the worst one-day fall ("dumped"), a rise and crash within its first days ("pumped and dumped"), the busiest day, and the pulse trace. |
| `GET /onchain/networks/solana/pools/{pool}/liquidity_events` | The largest liquidity removal, with its transaction ("liquidity pulled"; see [iCoin](https://coroner-six.vercel.app/c/FaNJaR3ksWSaxJJ92B5MEkQC5HrtuiQWCa8c1uTTFvYm?w=2jAuqCJn9xPpSrmCy27Wm3S2zrjPVKddHimB7jFiUbn7), $130,392 taken out the day after launch). CoinGecko keeps these from May 2026 and, on Solana, only for PumpSwap and Meteora DAMM v2 pools ([its docs](https://docs.coingecko.com/reference/pool-liquidity-events-contract-address#supported-networks); other pools answer "not tracked"), so this cause is rare: 1 of 82 dead coins in the three sample wallets that traded since May (12 Dec 2026). |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Mint and freeze authority, honeypot flag, developer holding, top 10 holder share, GeckoTerminal score (Part II of the certificate). |
| `GET /onchain/simple/networks/solana/token_price/{wSOL}` | SOL price, to show returned deposits in dollars. |

Every number on a certificate carries a numbered receipt: the endpoint path (never the key), the source and the time it was fetched. That includes what the wallet paid and what it could sell for. "Data by CoinGecko API" is shown wherever CoinGecko data appears.

Without a key (local development), Coroner falls back to CoinGecko's public onchain API (GeckoTerminal), which has the same response shapes but no wallet endpoints and a low rate limit.

## How Solana is used

- **Reading the wallet:** `getTokenAccountsByOwner` for both the Token and Token-2022 programs gives every account, its balance, its deposit, and whether it is frozen or controlled by someone else (those are never offered for burial).
- **The burial transaction:** for each ticked account, SPL Token `burnChecked` then `closeAccount`, with the deposit going back to the owner. Accounts are packed into as few transactions as fit under Solana's 1,232-byte limit (about 10 per transaction), with a compute budget, a small priority fee and a memo. The wallet signs them all in one approval (`signAllTransactions`), including Phantom, Solflare and other Wallet Standard wallets, and the Mobile Wallet Adapter on Android.
- **Safety before signing:** each account is re-read, and every transaction is run through `simulateTransaction` first. A coin Solana refuses is left out rather than blocking the rest, and what is left is run again. Transactions are sent about one a second (free RPC plans allow one send a second), and confirmation is tracked with `getSignatureStatuses`.
- **The test anyone can run:** the same re-read and `simulateTransaction` check, offered on every examination to visitors who don't own the wallet (`lib/burial-check.ts`). Nothing is signed or sent; Solana reports whether each transaction would succeed.
- **The Cemetery:** every burial carries a read-only marker address, `CoronerCemetery1111111111111111111111111111` (it owns nothing and signs nothing, like a Solana Pay reference). The Cemetery page lists burials straight from Solana with `getSignaturesForAddress`, so the record doesn't depend on Coroner's server.
- **RPC proxy:** the browser talks to Solana through `/api/rpc`, which only allows the methods a burial needs.

**Proof on mainnet (12 Dec 2026):** the site's **Test this burial on Solana** button, and `scripts/simulate-burial.ts` from the command line, build the exact transactions a wallet would be asked to sign and simulate them on mainnet without a signature. For CoinGecko's own example wallet (`J3k4...TR4p`), 80 dead or empty accounts packed into 8 transactions, and **8 of 8 would succeed**, using 28,000 to 64,000 compute units each. For the "A memecoin trader" sample, 13 of 13 succeed, closing 213 accounts. Both use the site's default ticks, which leave out dead coins that traded that week.

## How Coroner decides

| Status | Rule |
|---|---|
| Dead | No trade in any of its pools for 30 days, or under $100 of liquidity left across all its pools. Offered for burial; one that traded in the last 7 days starts unticked |
| Dying | Under $5,000 of liquidity, or no trade in 7 days (never offered for burial) |
| Alive | Trading, with enough liquidity to sell |

Dead coins are set apart in two ways. A **copycat** uses the symbol of one of Solana's 100 largest coins on CoinGecko without being listed as that coin (one sample wallet holds three TRUMP copycats), or hides invisible characters in its name so it looks like another in a wallet. A copycat that still trades keeps its status, with a warning. **No buy on record** means CoinGecko has no record of the wallet buying it: it came by transfer, by airdrop, or through a buy CoinGecko doesn't record.

"Could sell for" caps a coin's value at half its pool liquidity, and dead coins count as zero. A coin whose market lookup fails is left out of the examination and never offered for burial: unchecked is not the same as dead. The same goes for a coin whose top pool has gone quiet but whose other pools couldn't be read: it is shown as dead but not offered for burial until a later check succeeds.

**The real result** is realized profit on coins already sold, plus what the coins still held could sell for, minus what was paid for them. Three rules keep it fair:

- **Only from a whole trade history.** CoinGecko lists a wallet's coins most profitable first, so part of a history would leave out the losers. Coroner reads histories of up to 3,000 coins in full. Past that (wallets that trade that much are usually bots), it shows what died and why, but adds nothing up, and never calls a coin "never bought" just because its record wasn't reached.
- **Only tokens the wallet bought.** CoinGecko's realized figure counts a token sold without a recorded buy (an airdrop, a transfer in, SOL from an exchange) at zero cost, so its whole sale price shows as profit. Coroner counts profit only on as many tokens as the wallet is recorded buying, at CoinGecko's average buy and sell prices (`boughtRealized` in `lib/market.ts`), and values coins still held the same way, so selling at today's price never changes the result. What was left out is shown under the result ("Not counted, no buy on record"), because neither guess is safe: those tokens may have been free (an airdrop) or bought elsewhere at any price. One trader we measured on 12 Dec 2026 paid an average $139.71 for SOL and sold at $136.93, a loss on every coin, yet the record showed +$33,791 on SOL: it sold 300 SOL more than it bought, and those counted as free. Counting only the SOL it bought, that is a $7,238 loss.
- **SOL, stablecoins and staked SOL are left out.** They are the money a wallet trades with, not the coins it bets on. The list is in `lib/base-mints.ts`.

## Run it yourself

Needs Node 20+ and pnpm.

```bash
pnpm install
cp .env.example .env.local   # add COINGECKO_API_KEY; SOLANA_RPC_URL is optional
pnpm dev                     # http://localhost:3000
pnpm test                    # unit tests: classification, certificates, packing, CSV, safety
```

Scripts:

```bash
pnpm tsx scripts/autopsy.ts <wallet>             # the examination, in the terminal
pnpm tsx scripts/certificate.ts <mint>           # one death certificate
pnpm tsx scripts/simulate-burial.ts <wallet>     # build and simulate a wallet's burial on mainnet
pnpm tsx scripts/find-samples.ts <out.txt>       # recent buyers of trending coins whose history can be read
pnpm tsx scripts/measure.ts <out.json> @<out.txt>  # examine them all and add up the results
pnpm tsx scripts/measure.ts <out.json> --retry-failed  # re-examine only the wallets that failed (a busy RPC)
```

Stack: Next.js 16 (App Router, Cache Components), React 19, Tailwind 4, `@solana/web3.js`, `@solana/spl-token`, Solana wallet adapter. Fonts: Gloock, Public Sans, Courier Prime.

## Screenshots

At phone width, 12 Dec 2026: the first screen; the "A memecoin trader" sample; a TRUMP copycat's certificate (Part I, Part II and the underlying cause); the burial tested on Solana without a signature.

<p>
  <img src="docs/home.jpg" width="200" alt="Coroner's first screen: find out what killed your coins, a wallet box, and sample wallets">
  <img src="docs/examination.jpg" width="200" alt="Examination: 56 of 74 coins in this wallet are dead, and the real result of -$24,728">
  <img src="docs/certificate.jpg" width="200" alt="Certificate of a TRUMP copycat: liquidity ran out, lost over 99% on launch day, underlying cause a copycat">
  <img src="docs/burial-test.jpg" width="200" alt="Burial test: all 13 transactions would succeed, closing 213 accounts and returning 0.42189 SOL">
</p>

## Limits

- Not financial or tax advice. The loss record (CSV) is a starting point for an accountant, not a tax filing.
- What a wallet paid comes from CoinGecko's wallet data. Coins that arrived by transfer or airdrop have no known cost, so the real result leaves them out rather than guess. A coin bought with another wallet and sent over counts as arrived.
- Burning is permanent. Coroner only offers it for coins that have stopped trading, and asks before every transaction.
- Collectibles (NFTs) and frozen accounts are left alone.
- The copycat check knows Solana's 100 largest coins. A copycat of a smaller coin is only caught if its name hides characters.

## License

MIT
