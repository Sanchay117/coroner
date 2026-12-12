# Coroner

**Find out what killed your coins. Then bury them and get your SOL back.**

Paste any Solana wallet. Coroner checks every coin in it against CoinGecko, writes a death certificate for each dead one (born, peaked, died, and the chain of causes, each line with the API call behind it), shows what the dead coins really cost, and buries them in one wallet approval: it burns what is left and closes each account, so the 0.00204 SOL deposit in each comes back.

- **Try it (no sign-up, no wallet needed to look):** live link coming
- **Demo video:** coming
- **Track:** Consumer Apps, Long Tail (CoinGecko API x Superteam)

## Why

CoinGecko Research found that 73.3% of pump.fun wallets were in profit in April 2026, and says in the same report that unsold coins which went to zero are left out ([source](https://www.coingecko.com/research/publications/pump-fun-traders-are-making-a-comeback)). 11,564,909 coins listed on GeckoTerminal died in 2025 ([source](https://www.coingecko.com/research/publications/how-many-cryptocurrencies-failed)), and most of them are still in someone's wallet, each one holding a 0.00203928 SOL deposit ([source](https://solana.com/docs/core/accounts)).

Wallets show these coins as worth "$0.00" and say nothing else. Coroner tells the holder which ones are dead, why they died, what they cost, and gets the deposits back.

## How it works

1. **The examination.** Coroner reads every token account in the wallet from Solana and asks CoinGecko about each coin: when it last traded, how much liquidity its pools hold, and whether it ever left its launchpad. Plain rules sort each coin into alive, dying, dead or spam (shown on the site in full).
2. **The certificates.** Each dead coin gets a certificate laid out like the WHO international form of medical certificate of cause of death: Part I is the chain of events that killed it, most immediate first, each with the interval before death; Part II lists other conditions (mint authority kept, top 10 wallets holding most of the supply, a copycat name). A pulse trace draws its daily trading volume and goes flat at the last trade.
3. **The burial.** Tick the dead coins, approve once. Coroner burns what is left of each and closes its account. Every burial is tested on Solana before the wallet is asked to sign, and lands in the public Cemetery.

## How CoinGecko API is used

The product cannot exist without it: only CoinGecko's onchain data keeps dead pools, inactive tokens and their full price history, which is exactly what a death certificate needs.

| Endpoint | What Coroner does with it |
|---|---|
| `GET /onchain/networks/solana/tokens/multi/{mints}?include=top_pools&include_inactive_source=true` | Last trade time, liquidity, price and launchpad status (graduated or not) for up to 50 coins per call. This is the dead or alive verdict. |
| `GET /onchain/wallets/{wallet}/pnl?networks=solana` | Average buy price and realized profit per coin: what the wallet paid for the coins it still holds, and the "real result" next to realized PnL. |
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
- **Safety before signing:** each account is re-read, and every transaction is run through `simulateTransaction` first. A coin Solana refuses is left out rather than blocking the rest. Confirmation is tracked with `getSignatureStatuses`.
- **The Cemetery:** every burial carries a read-only marker address, `CoronerCemetery1111111111111111111111111111` (it owns nothing and signs nothing, like a Solana Pay reference). The Cemetery page lists burials straight from Solana with `getSignaturesForAddress`, so the record doesn't depend on Coroner's server.
- **RPC proxy:** the browser talks to Solana through `/api/rpc`, which only allows the methods a burial needs.

**Proof on mainnet (12 Dec 2026):** `scripts/simulate-burial.ts` builds the exact transactions the site would ask a wallet to sign and simulates them on mainnet without a signature. For CoinGecko's own example wallet (`J3k4...TR4p`), 87 dead or empty accounts packed into 9 transactions, and **9 of 9 would succeed**, using 28,000 to 61,000 compute units each.

## How Coroner decides

| Status | Rule |
|---|---|
| Dead | No trade in 30 days, or under $100 of liquidity left across all its pools |
| Dying | Under $5,000 of liquidity, or no trade in 7 days (never offered for burial) |
| Spam | Dead, and either a copycat (its name hides invisible characters to pass for a famous coin) or a coin CoinGecko has no record of the wallet buying |
| Alive | Trading, with enough liquidity to sell |

"Could sell for" caps a coin's value at half its pool liquidity, and dead coins count as zero. A coin whose market lookup fails is left out of the examination and never offered for burial: unchecked is not the same as dead.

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
```

Stack: Next.js 16 (App Router, Cache Components), React 19, Tailwind 4, `@solana/web3.js`, `@solana/spl-token`, Solana wallet adapter. Fonts: Gloock, Public Sans, Courier Prime.

## Screenshots

Coming with the live deploy.

## Limits

- Not financial or tax advice. The loss record (CSV) is a starting point for an accountant, not a tax filing.
- What a wallet paid comes from CoinGecko's wallet data. Coins that arrived by transfer or airdrop show "unknown", never a guess.
- Burning is permanent. Coroner only offers it for coins that have stopped trading, and asks before every transaction.
- Collectibles (NFTs) and frozen accounts are left alone.

## License

MIT
