// Writes a death certificate for one token, laid out like the WHO international form of medical
// certificate of cause of death: Part I is the chain of events that led to death, newest first,
// each with how long before death it began; Part II lists other conditions that contributed.
// Every line carries the CoinGecko call it came from.

import { cleanName, copycatNote, fmtDate, fmtPrice, fmtUsd, isHiddenName, lookalikeOf, RULES, shownName, shownSymbol } from "./classify";
import { cgMode } from "./cg";
import {
  getDailyCandles,
  getLiquidityEvents,
  getTokenInfo,
  getTokenPools,
  getTokensMarket,
  getTopSolanaCoins,
  latestPoolTrade,
  type Candle,
  type LiquidityEvent,
  type PoolSummary,
  type TokenInfo,
} from "./market";
import type { Receipt, TokenMarket, TopCoin } from "./types";

export interface Evidence {
  text: string;
  receipt?: Receipt;
  /** A link for facts that live elsewhere: a liquidity removal on Solscan, the real coin on CoinGecko. */
  link?: string;
  /** What the link says; "view transaction" if not set. */
  linkText?: string;
}

export type CauseCode = "honeypot" | "copycat" | "never_graduated" | "liquidity_pulled" | "dumped" | "faded" | "no_market" | "alive";

/**
 * How far along its launchpad's bonding curve a coin is, in words: "under 1%", "37%". Null when
 * CoinGecko has no figure (it reports 0). Capped at 99% because the coin never finished.
 */
export function graduationText(pct: number | null): string | null {
  if (pct === null || !Number.isFinite(pct) || pct <= 0) return null;
  if (pct < 1) return "under 1%";
  return `${Math.min(99, Math.round(pct))}%`;
}

/** One line of Part I: a condition, when it began, and how long before death that was. */
export interface ChainLine {
  code: CauseCode | "stopped" | "drained";
  text: string;
  onset: string | null;
  /** "6 months", "same day", "at death". */
  interval: string;
  evidence: Evidence[];
}

export interface Certificate {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  /** What a copycat passes for: a top Solana coin, or the symbol its hidden characters imitate. */
  impostorOf: string | null;
  issuedAt: string;
  mode: "pro" | "public";
  deceased: boolean;
  /** Not dead, but trading thinly or rarely: the examination's "dying". Never buried. */
  dying: boolean;
  born: { at: string | null; where: string | null; evidence: Evidence | null };
  peak: { priceUsd: number; at: string; evidence: Evidence } | null;
  died: { at: string | null; evidence: Evidence | null };
  /** The latest trade in any of its pools, with the call behind it. */
  lastTrade: { at: string | null; evidence: Evidence | null };
  livedDays: number | null;
  downFromPeakPct: number | null;
  liquidityUsd: number | null;
  liquidityEvidence: Evidence | null;
  priceUsd: number | null;
  /** The underlying cause: the one headline a reader takes away. */
  cause: { code: CauseCode; title: string; detail: string; evidence: Evidence[] };
  /** Part I, from the immediate cause down to the earliest condition. */
  chain: ChainLine[];
  /** Part II: other significant conditions. */
  complications: Evidence[];
  /** Daily candles, oldest first, for the pulse trace: [unix seconds, close, volume USD]. */
  chart: [number, number, number][];
  busiestDay: { at: string; volumeUsd: number } | null;
  receipts: Receipt[];
  /** False when a detail didn't load (rate limit, outage), so the site re-checks soon instead of keeping it. */
  complete: boolean;
}

const DEX_NAMES: Record<string, string> = {
  "pump-fun": "Pump.fun",
  pumpswap: "PumpSwap",
  "pump-swap": "PumpSwap",
  raydium: "Raydium",
  "raydium-clmm": "Raydium",
  "raydium-cpmm": "Raydium",
  "raydium-launchlab": "Raydium LaunchLab",
  meteora: "Meteora",
  "meteora-dlmm": "Meteora",
  "meteora-damm-v2": "Meteora",
  "meteora-dbc": "Meteora",
  orca: "Orca",
  "letsbonk-fun": "LetsBonk",
  "boop-fun": "Boop",
  moonshot: "Moonshot",
  believe: "Believe",
};

/** A stable certificate number from the mint, so the same coin always gets the same one. */
export function certificateNumber(mint: string): string {
  return `CR-${mint.slice(0, 4).toUpperCase()}-${mint.slice(-4).toUpperCase()}`;
}

export function dexName(id: string | null): string | null {
  if (!id) return null;
  return DEX_NAMES[id] ?? id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const DAY = 86_400_000;
/** Under this much traded in a day after a coin's last trade, the day is dust, not life. */
const DUST_USD = 1;
/** A share as a whole percent that never rounds to a false 100% or 0%: 99.6% reads "over 99%". */
export function fmtPct(x: number): string {
  const r = Math.round(x * 100);
  if (r >= 100 && x < 1) return "over 99%";
  if (r <= 0 && x > 0) return "under 1%";
  return `${r}%`;
}
const pct = fmtPct;
const utcDay = (isoAt: string | null) => Math.floor(Date.parse(isoAt ?? "1970") / DAY);
const iso = (unix: number) => new Date(unix * 1000).toISOString();

export function interval(fromIso: string | null, toIso: string | null): string {
  if (!fromIso || !toIso) return "unknown";
  const days = (Date.parse(toIso) - Date.parse(fromIso)) / DAY;
  if (days < 1) return "same day";
  if (days < 2) return "1 day";
  if (days < 60) return `${Math.floor(days)} days`;
  if (days < 730) return `${Math.floor(days / 30)} months`;
  return `${Math.floor(days / 365)} years`;
}

export interface Inputs {
  mint: string;
  market: TokenMarket | null;
  marketReceipt?: Receipt;
  info: { data: TokenInfo; receipt: Receipt } | null;
  pools: { data: PoolSummary[]; receipt: Receipt } | null;
  candles: { data: Candle[]; receipt: Receipt } | null;
  liquidity: { data: LiquidityEvent[]; receipt: Receipt; pool: string } | null;
  /** Solana's top coins on CoinGecko, to spot a copycat. */
  topCoins?: { data: TopCoin[]; receipt: Receipt } | null;
  now: number;
}

interface Finding {
  code: CauseCode;
  title: string;
  detail: string;
  line: string;
  onset: string | null;
  evidence: Evidence[];
}

/** Pure: turns fetched data into a certificate. Separate from fetching so it can be tested. */
export function writeCertificate(input: Inputs): Certificate {
  // CoinGecko's token-level last trade follows the token's top pool. A later trade in any of its other
  // pools wins, so a coin still trading on, say, its bonding curve is never declared dead.
  const poolLast = latestPoolTrade(input.pools?.data ?? []);
  const tokenLast = input.market?.lastTradeAt ?? null;
  const fromPools = Boolean(poolLast && (!tokenLast || Date.parse(poolLast) > Date.parse(tokenLast)));
  const m: TokenMarket | null = input.market
    ? {
        ...input.market,
        lastTradeAt: fromPools ? poolLast : tokenLast,
        lookalike: input.market.lookalike ?? (input.topCoins ? lookalikeOf(input.market, input.topCoins.data) : null),
      }
    : null;
  const x: Inputs = { ...input, market: m };

  const name = shownName(m?.name) || "Unknown token";
  const symbol = shownSymbol(m?.symbol) || x.mint.slice(0, 4);
  const hidesCharacters = Boolean(m && (m.name !== cleanName(m.name) || m.symbol !== cleanName(m.symbol)));
  const impostorOf = m?.lookalike ? `${m.lookalike.name} (${m.lookalike.symbol.toUpperCase()})` : hidesCharacters ? symbol : null;
  const nowIso = new Date(x.now).toISOString();

  // Birth: the oldest pool CoinGecko knows for the token.
  const pools = x.pools?.data ?? [];
  const firstPool = [...pools].filter((p) => p.createdAt).sort((a, b) => Date.parse(a.createdAt!) - Date.parse(b.createdAt!))[0] ?? null;
  const born = firstPool
    ? {
        at: firstPool.createdAt,
        where: dexName(firstPool.dex),
        evidence: { text: `First pool opened ${fmtDate(firstPool.createdAt)} on ${dexName(firstPool.dex) ?? "a DEX"}`, receipt: x.pools!.receipt },
      }
    : { at: null, where: null, evidence: null };

  // Death: no trade in any pool for a month, or liquidity too thin to matter.
  const lastTradeAt = m?.lastTradeAt ?? null;
  const daysSinceTrade = lastTradeAt ? (x.now - Date.parse(lastTradeAt)) / DAY : null;
  const liq = m?.liquidityUsd ?? null;
  const deceased =
    !m ||
    (daysSinceTrade !== null && daysSinceTrade >= RULES.deadDays) ||
    (liq !== null && liq < RULES.deadLiquidityUsd) ||
    (daysSinceTrade === null && (liq === null || liq < RULES.deadLiquidityUsd));
  const dying = !deceased && ((daysSinceTrade !== null && daysSinceTrade >= RULES.dyingDays) || (liq !== null && liq < RULES.dyingLiquidityUsd));
  const lastTrade = {
    at: lastTradeAt,
    evidence: lastTradeAt
      ? {
          text: fromPools ? `Last trade ${fmtDate(lastTradeAt)}, in one of its pools other than the top one` : `Last trade ${fmtDate(lastTradeAt)}`,
          receipt: fromPools ? x.pools?.receipt : x.marketReceipt,
        }
      : m
        ? { text: "No recorded trade", receipt: x.marketReceipt }
        : null,
  };
  const liquidityEvidence: Evidence | null = m ? { text: `${fmtUsd(liq)} of liquidity across its pools`, receipt: x.marketReceipt } : null;
  const diedAt = deceased ? (lastTradeAt ?? born.at) : null;
  const died = { at: diedAt, evidence: deceased ? lastTrade.evidence : null };
  const livedDays = born.at && died.at ? Math.max(0, Math.round((Date.parse(died.at) - Date.parse(born.at)) / DAY)) : null;

  // Life: daily candles, oldest first. A dead coin's life ends with its last trade, so a day after
  // that with under $1 traded is dust, left out of the pulse and of the price at death. (iCoin, 12 Dec
  // 2026: its pools last traded on 31 Oct, but the candles hold $0.05 traded on 9 Dec at 24 times its
  // death-day close, which made it look only 58% down from its peak instead of 98%.) A later day with
  // real volume stays: the two records disagree, and the certificate shows both.
  const deathDay = diedAt ? Math.floor(Date.parse(diedAt) / DAY) * (DAY / 1000) : null;
  const candles = [...(x.candles?.data ?? [])]
    .sort((a, b) => a[0] - b[0])
    .filter((c) => deathDay === null || c[0] <= deathDay || c[5] >= DUST_USD);
  const chart = candles.map((c) => [c[0], c[4], c[5]] as [number, number, number]);
  let peak: Certificate["peak"] = null;
  if (candles.length) {
    const top = candles.reduce((best, c) => (c[2] > best[2] ? c : best), candles[0]);
    peak = {
      priceUsd: top[2],
      at: iso(top[0]),
      evidence: { text: `Highest daily price ${fmtPrice(top[2])} on ${fmtDate(iso(top[0]))}`, receipt: x.candles!.receipt },
    };
  }
  const busiest = candles.reduce<Candle | null>((b, c) => (!b || c[5] > b[5] ? c : b), null);
  const lastClose = candles.length ? candles[candles.length - 1][4] : (m?.priceUsd ?? null);
  const downFromPeakPct = peak && lastClose !== null && peak.priceUsd > 0 ? Math.max(0, 1 - lastClose / peak.priceUsd) : null;

  const findings = collectFindings(x, candles, busiest, born.at);
  const cause = pickCause(x, findings, deceased, dying);

  // Part I: the immediate cause, then every finding, newest onset first.
  const chain: ChainLine[] = [];
  if (deceased && m) {
    const drained = liq !== null && liq < RULES.deadLiquidityUsd;
    chain.push({
      code: drained ? "drained" : "stopped",
      text: drained
        ? `Liquidity ran out: ${fmtUsd(liq)} left in its pools, so no sale can get anything back`
        : `Trading stopped: nobody has bought or sold it in any of its pools since ${fmtDate(lastTradeAt)}`,
      onset: diedAt,
      interval: "at death",
      evidence: drained ? (liquidityEvidence ? [liquidityEvidence] : []) : lastTrade.evidence ? [lastTrade.evidence] : [],
    });
    // Newest onset first; on the same day, the nearer cause comes before the deeper condition.
    const ordered = [...findings].sort((a, b) => utcDay(b.onset) - utcDay(a.onset) || DEPTH.indexOf(a.code) - DEPTH.indexOf(b.code));
    for (const f of ordered) {
      if (chain.length >= 4) break;
      chain.push({ code: f.code, text: f.line, onset: f.onset, interval: interval(f.onset, diedAt), evidence: f.evidence });
    }
  } else if (!m) {
    chain.push({ code: "no_market", text: cause.detail, onset: null, interval: "from birth", evidence: [] });
  }

  // Part II: conditions that made it worse.
  const complications: Evidence[] = [];
  const info = x.info?.data;
  if (info) {
    const r = x.info!.receipt;
    if (info.mintAuthority && info.mintAuthority !== "no") complications.push({ text: "Its creator can still mint more of it.", receipt: r });
    if (info.freezeAuthority && info.freezeAuthority !== "no") complications.push({ text: "Its creator can freeze holders' coins.", receipt: r });
    if (info.developerHoldingPct !== null && info.developerHoldingPct >= 10)
      complications.push({ text: `The developer still holds ${fmtPct(info.developerHoldingPct / 100)} of the supply.`, receipt: r });
    if (info.top10Pct !== null && info.top10Pct >= 50) complications.push({ text: `The top 10 wallets hold ${fmtPct(info.top10Pct / 100)} of the supply.`, receipt: r });
    if (info.gtScore !== null && info.gtScore < 30) complications.push({ text: `GeckoTerminal trust score ${Math.round(info.gtScore)} out of 100.`, receipt: r });
  }

  const receipts = [x.marketReceipt, x.pools?.receipt, x.candles?.receipt, x.info?.receipt, x.liquidity?.receipt, m?.lookalike ? x.topCoins?.receipt : undefined].filter(
    (r): r is Receipt => Boolean(r),
  );

  return {
    mint: x.mint,
    name,
    symbol,
    // A coin whose name is hidden (a slur or hate symbol) usually has a logo to match.
    image: m && (isHiddenName(m.name) || isHiddenName(m.symbol)) ? null : (m?.image ?? null),
    impostorOf,
    issuedAt: nowIso,
    mode: cgMode(),
    deceased,
    dying,
    born,
    peak,
    died,
    lastTrade,
    livedDays,
    downFromPeakPct,
    liquidityUsd: liq,
    liquidityEvidence,
    priceUsd: m?.priceUsd ?? null,
    cause,
    chain,
    complications,
    chart,
    busiestDay: busiest && busiest[5] > 0 ? { at: iso(busiest[0]), volumeUsd: busiest[5] } : null,
    receipts,
    complete: true,
  };
}

function collectFindings(x: Inputs, candles: Candle[], busiest: Candle | null, bornAt: string | null): Finding[] {
  const m = x.market;
  const out: Finding[] = [];
  if (!m) return out;

  if (x.info?.data.isHoneypot === "yes") {
    out.push({
      code: "honeypot",
      title: "Honeypot",
      detail: "Buyers could get in but could not sell. The trap was built into the coin.",
      line: "Honeypot: built so that buyers could not sell",
      onset: bornAt,
      evidence: [{ text: "Flagged as a honeypot", receipt: x.info.receipt }],
    });
  }

  // A copycat: looks like another coin from birth. Described by what the data shows, never by intent.
  if (copycatNote(m)) {
    const real = m.lookalike;
    const REAL = real ? `${real.name} (${real.symbol.toUpperCase()})` : null;
    out.push({
      code: "copycat",
      title: "A copycat",
      detail: real
        ? `It uses the symbol of ${REAL}, one of Solana's top coins, but CoinGecko doesn't list this token as that coin. Anyone who bought it as ${real.name} got a different coin.`
        : `Its name hides invisible characters so it looks like ${shownSymbol(m.symbol) || "a real token"} in a wallet. Anyone who bought it for the real one got a different coin.`,
      line: real ? `A copycat of ${REAL}: a different coin with the same symbol` : "A copycat: its name hides invisible characters",
      onset: bornAt,
      evidence: real
        ? [
            { text: `${real.name} is one of Solana's top coins on CoinGecko`, receipt: x.topCoins?.receipt },
            { text: "CoinGecko lists no coin at this token's address", receipt: x.marketReceipt },
            { text: `${real.name} on CoinGecko`, link: `https://www.coingecko.com/en/coins/${real.id}`, linkText: `the real ${real.symbol.toUpperCase()}` },
          ]
        : [{ text: "Name and symbol as CoinGecko records them", receipt: x.marketReceipt }],
    });
  }

  const lp = m.launchpad;
  if (lp && !lp.completed) {
    const where = dexName(x.pools?.data.find((p) => p.dex)?.dex ?? null) ?? "its launchpad";
    // CoinGecko reports 0 when it has no progress figure, so only quote a real one. The figure is where
    // the coin stands on the curve now, not its best moment.
    const progress = graduationText(lp.graduationPct);
    out.push({
      code: "never_graduated",
      title: "Never left its launchpad",
      detail: `It never raised enough on ${where} to move to an open trading pool, where most buyers are.${progress ? ` CoinGecko puts it at ${progress} of the way.` : ""}`,
      line: `Never left ${where}${progress ? ` (${progress} of the way to an open pool)` : ""}`,
      onset: bornAt,
      evidence: [{ text: `Launchpad status: not completed${progress ? `, ${progress} to graduation` : ""}`, receipt: x.marketReceipt }],
    });
  }

  // Liquidity pulled: one removal far larger than everything left (history from May 2026).
  const removes = (x.liquidity?.data ?? []).filter((e) => e.kind === "remove" && (e.usd ?? 0) >= 1000).sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
  const big = removes[0];
  if (big && (m.liquidityUsd ?? 0) < (big.usd ?? 0) * 0.1) {
    out.push({
      code: "liquidity_pulled",
      title: "Liquidity pulled",
      detail: `${fmtUsd(big.usd)} of liquidity was taken out in one transaction on ${fmtDate(big.at)}, leaving ${fmtUsd(m.liquidityUsd)}. The price never recovered.`,
      line: `${fmtUsd(big.usd)} of liquidity taken out in one transaction`,
      onset: big.at,
      evidence: [
        { text: `Removal of ${fmtUsd(big.usd)} by ${big.from.slice(0, 4)}...${big.from.slice(-4)}`, receipt: x.liquidity!.receipt, link: `https://solscan.io/tx/${big.txHash}` },
      ],
    });
  }

  // Dumped: the biggest one-day fall from the previous close (or from the open on day one), when the
  // price never got back to where it fell from.
  let worst: { drop: number; at: number; from: number; to: number; i: number } | null = null;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const from = i === 0 ? c[1] : candles[i - 1][4];
    const to = c[4];
    if (from > 0 && to < from) {
      const drop = 1 - to / from;
      if (!worst || drop > worst.drop) worst = { drop, at: c[0], from, to, i };
    }
  }
  const recovered = worst ? candles.slice(worst.i + 1).some((c) => c[2] >= worst!.from) : false;
  let dumped = false;
  if (worst && worst.drop >= 0.8 && !recovered) {
    dumped = true;
    const onLaunchDay = worst.i === 0;
    out.push({
      code: "dumped",
      title: onLaunchDay ? "Dumped on launch day" : "Dumped",
      detail: `Lost ${pct(worst.drop)} of its value in a single day (${fmtDate(iso(worst.at))}), from ${fmtPrice(worst.from)} to ${fmtPrice(worst.to)}. It never came back.`,
      line: `Lost ${pct(worst.drop)} of its value in one day${onLaunchDay ? ", the day it launched" : ""}`,
      onset: iso(worst.at),
      evidence: [{ text: `Daily candle for ${fmtDate(iso(worst.at))}`, receipt: x.candles!.receipt }],
    });
  } else if (candles.length > 0) {
    // Pumped and dumped: a life of a few days that ended far below its peak. A daily candle's high
    // catches a pump and dump inside one day, which a fall from close to close misses.
    const last = candles[candles.length - 1];
    const lifeDays = Math.round((last[0] - candles[0][0]) / 86_400);
    const top = candles.reduce((b, c) => (c[2] > b[2] ? c : b), candles[0]);
    const fall = top[2] > 0 ? 1 - last[4] / top[2] : 0;
    if (lifeDays <= 3 && fall >= 0.8) {
      dumped = true;
      const sameDay = lifeDays === 0;
      out.push({
        code: "dumped",
        title: sameDay ? "Pumped and dumped on launch day" : "Pumped and dumped",
        detail: `Rose to ${fmtPrice(top[2])} on ${fmtDate(iso(top[0]))}, then fell ${pct(fall)} ${sameDay ? "before the day was out" : `within ${lifeDays + 1} days of its first trade`}.${busiest && busiest[5] > 0 ? ` ${fmtUsd(busiest[5])} changed hands on its busiest day.` : ""}`,
        line: `Pumped and dumped${sameDay ? " on launch day" : ""}: up to ${fmtPrice(top[2])}, then down ${pct(fall)}`,
        onset: iso(top[0]),
        evidence: [{ text: `Daily candles: high ${fmtPrice(top[2])}, last close ${fmtPrice(last[4])}`, receipt: x.candles!.receipt }],
      });
    }
  }

  // Faded: trading peaked, then dried up. Not said of a coin that crashed.
  if (!dumped && busiest && busiest[5] > 0) {
    out.push({
      code: "faded",
      title: "Faded away",
      detail: `Trading peaked at ${fmtUsd(busiest[5])} in a day on ${fmtDate(iso(busiest[0]))}, then dried up. The last trade was ${fmtDate(m.lastTradeAt)}.`,
      line: `Interest faded after its busiest day (${fmtUsd(busiest[5])} traded)`,
      onset: iso(busiest[0]),
      evidence: [{ text: `Busiest day ${fmtDate(iso(busiest[0]))}`, receipt: x.candles!.receipt }],
    });
  }
  return out;
}

const PRIORITY: CauseCode[] = ["honeypot", "copycat", "liquidity_pulled", "dumped", "never_graduated", "faded"];
/** From the most immediate cause to the deepest underlying condition, for ordering Part I. */
const DEPTH: CauseCode[] = ["faded", "dumped", "liquidity_pulled", "never_graduated", "copycat", "honeypot"];

function pickCause(x: Inputs, findings: Finding[], deceased: boolean, dying: boolean): Certificate["cause"] {
  const m = x.market;
  if (!m) {
    return {
      code: "no_market",
      title: "Never traded",
      detail: "CoinGecko has no trading pool for this coin on any exchange it tracks. It was likely sent to wallets as spam.",
      evidence: [],
    };
  }
  const honeypot = findings.find((f) => f.code === "honeypot");
  if (honeypot) return { code: honeypot.code, title: honeypot.title, detail: honeypot.detail, evidence: honeypot.evidence };
  if (!deceased) {
    const copycat = copycatNote(m);
    const warning = copycat ? ` Careful: a copycat, ${copycat}.` : "";
    const evidence = x.marketReceipt ? [{ text: "Current liquidity and last trade", receipt: x.marketReceipt }] : [];
    if (dying) {
      const when = m.lastTradeAt ? `the last trade was ${fmtDate(m.lastTradeAt)}` : "no trade is on record";
      return {
        code: "alive",
        title: "Dying",
        detail: `Still trading, but barely: ${when} and ${fmtUsd(m.liquidityUsd)} of liquidity is left. Coroner never buries a coin that still trades.${warning}`,
        evidence,
      };
    }
    return { code: "alive", title: "Not dead yet", detail: `Still trading, with ${fmtUsd(m.liquidityUsd)} of liquidity.${warning}`, evidence };
  }
  for (const code of PRIORITY) {
    const f = findings.find((g) => g.code === code);
    if (f) return { code: f.code, title: f.title, detail: f.detail, evidence: f.evidence };
  }
  return {
    code: "faded",
    title: "Faded away",
    detail: `Trading dried up. The last trade was ${fmtDate(m.lastTradeAt)}.`,
    evidence: x.marketReceipt ? [{ text: "Last trade time", receipt: x.marketReceipt }] : [],
  };
}

/** A missing detail (rate limit, outage) should thin the certificate, not void it. */
async function optional<T>(p: Promise<T | null>, onFail: () => void): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.warn("certificate detail skipped:", (e as Error).message);
    onFail();
    return null;
  }
}

/** Fetches everything a certificate needs. One token, about six calls, cached for hours. */
export async function certificateFor(mint: string, now = Date.now()): Promise<Certificate> {
  const [{ markets, receipts, failed }, topCoins] = await Promise.all([getTokensMarket([mint]), getTopSolanaCoins().catch(() => null)]);
  // Without the market lookup we can't tell "never traded" from "unknown": don't guess.
  if (failed.length) throw new Error("CoinGecko market data unavailable");
  const market = markets.get(mint) ?? null;
  let skipped = 0;
  const skip = () => skipped++;
  const [info, pools, candles] = await Promise.all([
    market ? optional(getTokenInfo(mint), skip) : Promise.resolve(null),
    market ? optional(getTokenPools(mint), skip) : Promise.resolve(null),
    market ? optional(getDailyCandles(mint, market.topPool), skip) : Promise.resolve(null),
  ]);
  let liquidity: Inputs["liquidity"] = null;
  const mainPool = market?.launchpad?.migratedPool ?? market?.topPool ?? null;
  if (market && mainPool && cgMode() === "pro") {
    const ev = await optional(getLiquidityEvents(mainPool), skip);
    if (ev) liquidity = { ...ev, pool: mainPool };
  }
  const cert = writeCertificate({ mint, market, marketReceipt: receipts[0], info, pools, candles, liquidity, topCoins, now });
  return { ...cert, complete: skipped === 0 };
}
