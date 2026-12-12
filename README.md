# Coroner

**Find out what killed your Solana coins, then bury them and get your SOL back.**

Try it, no sign-up: [coroner-six.vercel.app](https://coroner-six.vercel.app) · Video: coming · Code: this repo · Track: Consumer Apps, Long Tail (CoinGecko API x Superteam)

On 12 December 2026, a Solana trader bought one of that day's trending coins. Their wallet still held 75 coins, and 59 of them were dead: no trade in 30 days, or under $100 of liquidity left. The wallet shows each one as "$0.00" and says nothing else. Across 92 traders who bought a trending coin that day, 617 of the 1,649 coins they held were dead ([data and method](data/)).

CoinGecko found 73.3% of pump.fun wallets in profit in April 2026, and notes that unsold coins which went to zero are left out ([source](https://www.coingecko.com/research/publications/pump-fun-traders-are-making-a-comeback)). Coroner counts them.

1. **Paste any Solana wallet**, or open a sample. Coroner checks every coin against CoinGecko and sorts it into alive, dying, dead or spam, by when it last traded and how much liquidity is left.
2. **Open a dead coin** to read its death certificate, laid out like the WHO cause-of-death form: born, peaked, died, and the chain of causes, each line linked to the CoinGecko call behind it.
3. **Connect, tick the dead coins and approve once.** Coroner burns what is left and closes each account, so the SOL deposit it holds comes back. Each burial is listed in a public Cemetery read from Solana.

Coroner never holds your coins or SOL. It tests every transaction on Solana before you sign, and never offers a coin it couldn't check.

**Proof you can run:** on any examination, **Test this burial on Solana** has Solana run the exact burial transactions without a signature. For CoinGecko's own example wallet on 12 Dec 2026: 9 of 9 transactions succeed, closing 87 accounts and returning 0.1772 SOL. Across the 92 traders, 3,680 accounts Coroner can close hold 5.95 SOL.

### For judges: try it in 60 seconds

1. Open the live link. No sign-up, no wallet needed to look.
2. Tap **A memecoin trader** under the wallet box: most of its coins are dead, and the real result sits next to the profit on coins it sold.
3. Tap any dead coin's tag for its certificate, then tap a small receipt number to see the exact CoinGecko call and when it was made.
4. Press **Test this burial on Solana**: Solana runs the exact transactions without a signature and shows what would come back. To bury for real, connect a wallet that holds junk coins, tick them, press **Bury**, approve once.

## Why

11,564,909 coins listed on GeckoTerminal died in 2025 ([source](https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed)), and anyone who held one when it died still has it. Each one sits in its own token account with a refundable SOL deposit: 0.00204 SOL for accounts opened before September 2026, less for newer ones since Solana began cutting rent in steps ([source](https://solana.com/upgrades/reduced-rent)). Closing the account returns the deposit in full.

Wallets show dead coins as worth "$0.00" and say nothing else. Coroner tells the holder which ones are dead, why they died, what they cost, and gets the deposits back.

## How it works

1. **The examination.** Coroner reads every token account in the wallet from Solana and asks CoinGecko about each coin: when it last traded, how much liquidity its pools hold, and whether it ever left its launchpad. Plain rules sort each coin into alive, dying, dead or spam (shown on the site in full).
2. **The certificates.** Each dead coin gets a certificate laid out like the WHO international form of medical certificate of cause of death: Part I is the chain of events that killed it, most immediate first, each with the interval before death; Part II lists other conditions (mint authority kept, top 10 wallets holding most of the supply, a copycat name). A pulse trace draws its daily trading volume and goes flat at the last trade.
3. **The burial.** Tick the dead coins, approve once. Coroner burns what is left of each and closes its account. Every burial is tested on Solana before the wallet is asked to sign, and lands in the public Cemetery.

## How CoinGecko API is used

The product cannot exist without it: only CoinGecko's onchain data keeps dead pools, inactive tokens and their full price history, which is exactly what a death certificate needs.

| Endpoint | What Coroner does with it |
|---|---|
| `GET /onchain/networks/solana/tokens/multi/{mints}?include=top_pools&include_inactive_source=true` | Last trade time, liquidity, price and launchpad status (graduated or not) for up to 50 coins per call. This is the dead or alive verdict. |
| `GET /onchain/wallets/{wallet}/pnl?networks=solana&per_page=300` | Average buy price and realized profit per coin: what the wallet paid for the coins it still holds, and the "real result" next to realized PnL. The first page gives `total_tokens`; a history of up to 3,000 coins is then read in full, the remaining pages in parallel. |
| `GET /onchain/wallets/{wallet}/balances?networks=solana` | Current value of each holding. |
| `GET /onchain/networks/solana/tokens/{mint}/pools?include_inactive_source=true` | Date and place of birth: the coin's first pool and its DEX. |
| `GET /onchain/networks/solana/tokens/{mint}/ohlcv/day?include_inactive_source=true` | Daily candles over the coin's whole life: peak price, the worst one-day fall ("dumped"), the busiest day, and the pulse trace. |
| `GET /onchain/networks/solana/pools/{pool}/liquidity_events` | The largest liquidity removal, with its transaction ("liquidity pulled"). |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Mint and freeze authority, honeypot flag, developer holding, top 10 holder share, GeckoTerminal score (Part II of the certificate). |
| `GET /onchain/simple/networks/solana/token_price/{wSOL}` | SOL price, to show returned deposits in dollars. |

Every number on a certificate carries a numbered receipt: the endpoint path (never the key), the source and the time it was fetched. "Data by CoinGecko API" is shown wherever CoinGecko data appears.

Without a key (local development), Coroner falls back to CoinGecko's public onchain API (GeckoTerminal), which has the same response shapes but no wallet endpoints and a low rate limit.

## How Solana is used

- **Reading the wallet:** `getTokenAccountsByOwner` for both the Token and Token-2022 programs gives every account, its balance, its deposit, and whether it is frozen or controlled by someone else (those are never offered for burial).
- **The burial transaction:** for each ticked account, SPL Token `burnChecked` then `closeAccount`, with the deposit going back to the owner. Accounts are packed into as few transactions as fit under Solana's 1,232-byte limit (about 10 per transaction), with a compute budget, a small priority fee and a memo. The wallet signs them all in one approval (`signAllTransactions`), including Phantom, Solflare and other Wallet Standard wallets, and the Mobile Wallet Adapter on Android.
- **Safety before signing:** each account is re-read, and every transaction is run through `simulateTransaction` first. A coin Solana refuses is left out rather than blocking the rest, and what is left is run again. Transactions are sent about one a second (free RPC plans allow one send a second), and confirmation is tracked with `getSignatureStatuses`.
- **The test anyone can run:** the same re-read and `simulateTransaction` check, offered on every examination to visitors who don't own the wallet (`lib/burial-check.ts`). Nothing is signed or sent; Solana reports whether each transaction would succeed.
- **The Cemetery:** every burial carries a read-only marker address, `CoronerCemetery1111111111111111111111111111` (it owns nothing and signs nothing, like a Solana Pay reference). The Cemetery page lists burials straight from Solana with `getSignaturesForAddress`, so the record doesn't depend on Coroner's server.
- **RPC proxy:** the browser talks to Solana through `/api/rpc`, which only allows the methods a burial needs.

**Proof on mainnet (12 Dec 2026):** the site's **Test this burial on Solana** button, and `scripts/simulate-burial.ts` from the command line, build the exact transactions a wallet would be asked to sign and simulate them on mainnet without a signature. For CoinGecko's own example wallet (`J3k4...TR4p`), 87 dead or empty accounts packed into 9 transactions, and **9 of 9 would succeed**, using 28,000 to 61,000 compute units each. For the "A memecoin trader" sample, 13 of 13 succeed, closing 220 accounts.

## How Coroner decides

| Status | Rule |
|---|---|
| Dead | No trade in 30 days, or under $100 of liquidity left across all its pools |
| Dying | Under $5,000 of liquidity, or no trade in 7 days (never offered for burial) |
| Spam | Dead, and either a copycat (its name hides invisible characters to pass for a famous coin) or a coin CoinGecko has no record of the wallet buying |
| Alive | Trading, with enough liquidity to sell |

"Could sell for" caps a coin's value at half its pool liquidity, and dead coins count as zero. A coin whose market lookup fails is left out of the examination and never offered for burial: unchecked is not the same as dead.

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

Coming with the live deploy.

## Limits

- Not financial or tax advice. The loss record (CSV) is a starting point for an accountant, not a tax filing.
- What a wallet paid comes from CoinGecko's wallet data. Coins that arrived by transfer or airdrop have no known cost, so the real result leaves them out rather than guess. A coin bought with another wallet and sent over counts as arrived.
- Burning is permanent. Coroner only offers it for coins that have stopped trading, and asks before every transaction.
- Collectibles (NFTs) and frozen accounts are left alone.

## License

MIT
