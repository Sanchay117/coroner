// Writes a death certificate for one token, laid out like the WHO international form of medical
// certificate of cause of death: Part I is the chain of events that led to death, newest first,
// each with how long before death it began; Part II lists other conditions that contributed.
// Every line carries the CoinGecko call it came from.

import { cleanName, fmtDate, fmtPrice, fmtUsd, isHiddenName, RULES, shownName, shownSymbol } from "./classify";
import { cgMode } from "./cg";
import {
  getDailyCandles,
  getLiquidityEvents,
  getTokenInfo,
  getTokenPools,
  getTokensMarket,
  type Candle,
  type LiquidityEvent,
  type PoolSummary,
  type TokenInfo,
} from "./market";
import type { Receipt, TokenMarket } from "./types";

export interface Evidence {
  text: string;
  receipt?: Receipt;
  /** A Solscan link for onchain facts such as a liquidity removal. */
  link?: string;
}

export type CauseCode = "honeypot" | "never_graduated" | "liquidity_pulled" | "dumped" | "faded" | "no_market" | "alive";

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
  impostorOf: string | null;
  issuedAt: string;
  mode: "pro" | "public";
  deceased: boolean;
  born: { at: string | null; where: string | null; evidence: Evidence | null };
  peak: { priceUsd: number; at: string; evidence: Evidence } | null;
  died: { at: string | null; evidence: Evidence | null };
  livedDays: number | null;
  downFromPeakPct: number | null;
  liquidityUsd: number | null;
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
const pct = (x: number) => `${Math.round(x * 100)}%`;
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
export function writeCertificate(x: Inputs): Certificate {
  const m = x.market;
  const name = shownName(m?.name) || "Unknown token";
  const symbol = shownSymbol(m?.symbol) || x.mint.slice(0, 4);
  const impostorOf = m && (m.name !== cleanName(m.name) || m.symbol !== cleanName(m.symbol)) ? symbol : null;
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

  // Life: daily candles, oldest first.
  const candles = [...(x.candles?.data ?? [])].sort((a, b) => a[0] - b[0]);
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

  // Death: the last trade, or liquidity too thin to matter.
  const lastTradeAt = m?.lastTradeAt ?? null;
  const daysSinceTrade = lastTradeAt ? (x.now - Date.parse(lastTradeAt)) / DAY : null;
  const liq = m?.liquidityUsd ?? null;
  const deceased =
    !m ||
    (daysSinceTrade !== null && daysSinceTrade >= RULES.deadDays) ||
    (liq !== null && liq < RULES.deadLiquidityUsd) ||
    (daysSinceTrade === null && (liq === null || liq < RULES.deadLiquidityUsd));
  const diedAt = deceased ? (lastTradeAt ?? born.at) : null;
  const died = {
    at: diedAt,
    evidence: lastTradeAt
      ? { text: `Last trade ${fmtDate(lastTradeAt)}; ${fmtUsd(liq)} of liquidity left`, receipt: x.marketReceipt }
      : m
        ? { text: `No recorded trade; ${fmtUsd(liq)} of liquidity`, receipt: x.marketReceipt }
        : null,
  };
  const livedDays = born.at && died.at ? Math.max(0, Math.round((Date.parse(died.at) - Date.parse(born.at)) / DAY)) : null;

  const findings = collectFindings(x, candles, busiest, born.at);
  const cause = pickCause(x, findings, deceased);

  // Part I: the immediate cause, then every finding, newest onset first.
  const chain: ChainLine[] = [];
  if (deceased && m) {
    const drained = liq !== null && liq < RULES.deadLiquidityUsd;
    chain.push({
      code: drained ? "drained" : "stopped",
      text: drained
        ? `Liquidity ran out: ${fmtUsd(liq)} left in its pools, so no sale can get anything back`
        : `Trading stopped: nobody has bought or sold it since ${fmtDate(lastTradeAt)}`,
      onset: diedAt,
      interval: "at death",
      evidence: died.evidence ? [died.evidence] : [],
    });
    // Newest onset first; on the same day, the nearer cause comes before the deeper condition.
    const ordered = [...findings].sort(
      (a, b) => Date.parse(b.onset ?? "1970") - Date.parse(a.onset ?? "1970") || DEPTH.indexOf(a.code) - DEPTH.indexOf(b.code),
    );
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
  if (impostorOf) complications.push({ text: `A copycat: its name hides invisible characters so it looks like ${impostorOf}.`, receipt: x.marketReceipt });
  if (info) {
    const r = x.info!.receipt;
    if (info.mintAuthority && info.mintAuthority !== "no") complications.push({ text: "Its creator can still mint more of it.", receipt: r });
    if (info.freezeAuthority && info.freezeAuthority !== "no") complications.push({ text: "Its creator can freeze holders' coins.", receipt: r });
    if (info.developerHoldingPct !== null && info.developerHoldingPct >= 10)
      complications.push({ text: `The developer still holds ${info.developerHoldingPct.toFixed(1)}% of the supply.`, receipt: r });
    if (info.top10Pct !== null && info.top10Pct >= 50) complications.push({ text: `The top 10 wallets hold ${info.top10Pct.toFixed(1)}% of the supply.`, receipt: r });
    if (info.gtScore !== null && info.gtScore < 30) complications.push({ text: `GeckoTerminal trust score ${Math.round(info.gtScore)} out of 100.`, receipt: r });
  }

  const receipts = [x.marketReceipt, x.pools?.receipt, x.candles?.receipt, x.info?.receipt, x.liquidity?.receipt].filter((r): r is Receipt => Boolean(r));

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
    born,
    peak,
    died,
    livedDays,
    downFromPeakPct,
    liquidityUsd: liq,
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

  const lp = m.launchpad;
  if (lp && !lp.completed) {
    const where = dexName(x.pools?.data.find((p) => p.dex)?.dex ?? null) ?? "its launchpad";
    // CoinGecko reports 0 when it has no progress figure, so only quote a real one. The figure is where
    // the coin stands on the curve now, not its best moment.
    const progress = graduationText(lp.graduationPct);
    out.push({
      code: "never_graduated",
      title: "Never graduated",
      detail: `Stayed on the ${where} bonding curve and never raised enough to move to a real pool.${progress ? ` CoinGecko puts it at ${progress} of the way.` : ""}`,
      line: `Never left the ${where} bonding curve${progress ? ` (${progress} of the way to graduating)` : ""}`,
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

  // Dumped: the biggest one-day fall from the previous close (or from the open on day one).
  let worst: { drop: number; at: number; from: number; to: number } | null = null;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const from = i === 0 ? c[1] : candles[i - 1][4];
    const to = c[4];
    if (from > 0 && to < from) {
      const drop = 1 - to / from;
      if (!worst || drop > worst.drop) worst = { drop, at: c[0], from, to };
    }
  }
  if (worst && worst.drop >= 0.8) {
    const onLaunchDay = candles.length > 0 && worst.at === candles[0][0];
    out.push({
      code: "dumped",
      title: onLaunchDay ? "Dumped on launch day" : "Dumped",
      detail: `Lost ${pct(worst.drop)} of its value in a single day (${fmtDate(iso(worst.at))}), from ${fmtPrice(worst.from)} to ${fmtPrice(worst.to)}. It never came back.`,
      line: `Lost ${pct(worst.drop)} of its value in one day${onLaunchDay ? ", the day it launched" : ""}`,
      onset: iso(worst.at),
      evidence: [{ text: `Daily candle for ${fmtDate(iso(worst.at))}`, receipt: x.candles!.receipt }],
    });
  }

  // Faded: trading peaked, then dried up.
  if (busiest && busiest[5] > 0) {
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

const PRIORITY: CauseCode[] = ["honeypot", "liquidity_pulled", "dumped", "never_graduated", "faded"];
/** From the most immediate cause to the deepest underlying condition, for ordering Part I. */
const DEPTH: CauseCode[] = ["faded", "dumped", "liquidity_pulled", "never_graduated", "honeypot"];

function pickCause(x: Inputs, findings: Finding[], deceased: boolean): Certificate["cause"] {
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
    return {
      code: "alive",
      title: "Not dead yet",
      detail: `Still trading, with ${fmtUsd(m.liquidityUsd)} of liquidity.`,
      evidence: x.marketReceipt ? [{ text: "Current liquidity and last trade", receipt: x.marketReceipt }] : [],
    };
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

/** Fetches everything a certificate needs. One token, about five calls, cached for hours. */
export async function certificateFor(mint: string, now = Date.now()): Promise<Certificate> {
  const { markets, receipts, failed } = await getTokensMarket([mint]);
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
  const cert = writeCertificate({ mint, market, marketReceipt: receipts[0], info, pools, candles, liquidity, now });
  return { ...cert, complete: skipped === 0 };
}
