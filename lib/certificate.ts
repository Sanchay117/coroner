// Writes a death certificate for one token: when it was born, when it peaked, when it died, and
// the most likely cause, each line backed by the CoinGecko call it came from.

import { cleanName, fmtDate, fmtUsd, RULES } from "./classify";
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
  cause: { code: CauseCode; title: string; detail: string; evidence: Evidence[] };
  complications: Evidence[];
  /** Daily closes, oldest first, for the life chart: [unix seconds, close]. */
  chart: [number, number][];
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
  "meteora-dbc": "Meteora DBC",
  orca: "Orca",
  "letsbonk-fun": "LetsBonk",
  "boop-fun": "Boop",
  moonshot: "Moonshot",
  believe: "Believe",
};

export function dexName(id: string | null): string | null {
  if (!id) return null;
  return DEX_NAMES[id] ?? id.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const DAY = 86_400_000;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const iso = (unix: number) => new Date(unix * 1000).toISOString();

interface Inputs {
  mint: string;
  market: TokenMarket | null;
  marketReceipt?: Receipt;
  info: { data: TokenInfo; receipt: Receipt } | null;
  pools: { data: PoolSummary[]; receipt: Receipt } | null;
  candles: { data: Candle[]; receipt: Receipt } | null;
  liquidity: { data: LiquidityEvent[]; receipt: Receipt; pool: string } | null;
  now: number;
}

/** Pure: turns fetched data into a certificate. Separate from fetching so it can be tested. */
export function writeCertificate(x: Inputs): Certificate {
  const m = x.market;
  const name = cleanName(m?.name) || "Unknown token";
  const symbol = cleanName(m?.symbol) || x.mint.slice(0, 4);
  const impostorOf = m && (m.name !== cleanName(m.name) || m.symbol !== cleanName(m.symbol)) ? symbol : null;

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
  const chart = candles.map((c) => [c[0], c[4]] as [number, number]);
  let peak: Certificate["peak"] = null;
  if (candles.length) {
    const top = candles.reduce((best, c) => (c[2] > best[2] ? c : best), candles[0]);
    peak = {
      priceUsd: top[2],
      at: iso(top[0]),
      evidence: { text: `Highest daily price ${fmtUsd(top[2])} on ${fmtDate(iso(top[0]))}`, receipt: x.candles!.receipt },
    };
  }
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
  const died = {
    at: deceased ? lastTradeAt : null,
    evidence: lastTradeAt
      ? { text: `Last trade ${fmtDate(lastTradeAt)}; ${fmtUsd(liq)} of liquidity left`, receipt: x.marketReceipt }
      : m
        ? { text: `No recorded trade; ${fmtUsd(liq)} of liquidity`, receipt: x.marketReceipt }
        : null,
  };
  const livedDays = born.at && died.at ? Math.max(0, Math.round((Date.parse(died.at) - Date.parse(born.at)) / DAY)) : null;

  const cause = findCause(x, candles, deceased);

  const complications: Evidence[] = [];
  const info = x.info?.data;
  if (info) {
    const r = x.info!.receipt;
    if (info.mintAuthority && info.mintAuthority !== "no") complications.push({ text: "Its creator can still mint more tokens.", receipt: r });
    if (info.freezeAuthority && info.freezeAuthority !== "no") complications.push({ text: "Its creator can freeze holders' tokens.", receipt: r });
    if (info.developerHoldingPct !== null && info.developerHoldingPct >= 10)
      complications.push({ text: `The developer still holds ${info.developerHoldingPct.toFixed(1)}% of the supply.`, receipt: r });
    if (info.top10Pct !== null && info.top10Pct >= 50) complications.push({ text: `The top 10 wallets hold ${info.top10Pct.toFixed(1)}% of the supply.`, receipt: r });
    if (info.gtScore !== null && info.gtScore < 30) complications.push({ text: `GeckoTerminal trust score ${Math.round(info.gtScore)} out of 100.`, receipt: r });
  }
  if (impostorOf) complications.unshift({ text: `A copycat: the name hides invisible characters so it looks like ${impostorOf}.`, receipt: x.marketReceipt });

  return {
    mint: x.mint,
    name,
    symbol,
    image: m?.image ?? null,
    impostorOf,
    issuedAt: new Date(x.now).toISOString(),
    mode: cgMode(),
    deceased,
    born,
    peak,
    died,
    livedDays,
    downFromPeakPct,
    liquidityUsd: liq,
    cause,
    complications,
    chart,
  };
}

function findCause(x: Inputs, candles: Candle[], deceased: boolean): Certificate["cause"] {
  const m = x.market;
  if (!m) {
    return {
      code: "no_market",
      title: "Never traded",
      detail: "CoinGecko has no trading pool for this token on any exchange it tracks. It was likely sent to wallets as spam.",
      evidence: [],
    };
  }
  if (x.info?.data.isHoneypot === "yes") {
    return {
      code: "honeypot",
      title: "Honeypot",
      detail: "Buyers could get in but could not sell. The trap was built into the token.",
      evidence: [{ text: "Flagged as a honeypot", receipt: x.info.receipt }],
    };
  }
  if (!deceased) {
    return {
      code: "alive",
      title: "Not dead yet",
      detail: `Still trading, with ${fmtUsd(m.liquidityUsd)} of liquidity.`,
      evidence: x.marketReceipt ? [{ text: "Current liquidity and last trade", receipt: x.marketReceipt }] : [],
    };
  }
  const lp = m.launchpad;
  if (lp && !lp.completed) {
    const where = dexName(x.pools?.data.find((p) => p.dex)?.dex ?? null) ?? "its launchpad";
    const reached = lp.graduationPct !== null ? ` It got ${Math.round(lp.graduationPct)}% of the way.` : "";
    return {
      code: "never_graduated",
      title: "Never graduated",
      detail: `Stayed on the ${where} bonding curve and never raised enough to move to a real pool.${reached}`,
      evidence: [{ text: `Launchpad status: not completed${lp.graduationPct !== null ? `, ${Math.round(lp.graduationPct)}% to graduation` : ""}`, receipt: x.marketReceipt }],
    };
  }
  // Liquidity pulled: one removal larger than everything left, recorded since May 2026.
  const removes = (x.liquidity?.data ?? []).filter((e) => e.kind === "remove" && (e.usd ?? 0) >= 1000).sort((a, b) => (b.usd ?? 0) - (a.usd ?? 0));
  const big = removes[0];
  if (big && (m.liquidityUsd ?? 0) < (big.usd ?? 0) * 0.1) {
    return {
      code: "liquidity_pulled",
      title: "Liquidity pulled",
      detail: `${fmtUsd(big.usd)} of liquidity was taken out in one transaction on ${fmtDate(big.at)}, leaving ${fmtUsd(m.liquidityUsd)}. The price never recovered.`,
      evidence: [
        { text: `Removal of ${fmtUsd(big.usd)} by ${big.from.slice(0, 4)}...${big.from.slice(-4)}`, receipt: x.liquidity!.receipt, link: `https://solscan.io/tx/${big.txHash}` },
      ],
    };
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
    return {
      code: "dumped",
      title: onLaunchDay ? "Dumped on launch day" : "Dumped",
      detail: `Lost ${pct(worst.drop)} of its value in a single day (${fmtDate(iso(worst.at))}), from ${fmtUsd(worst.from)} to ${fmtUsd(worst.to)}. It never came back.`,
      evidence: [{ text: `Daily candle for ${fmtDate(iso(worst.at))}`, receipt: x.candles!.receipt }],
    };
  }
  // Faded: trading dried up.
  const busiest = candles.reduce<Candle | null>((b, c) => (!b || c[5] > b[5] ? c : b), null);
  return {
    code: "faded",
    title: "Faded away",
    detail: busiest
      ? `Trading peaked at ${fmtUsd(busiest[5])} in a day on ${fmtDate(iso(busiest[0]))}, then dried up. The last trade was ${fmtDate(m.lastTradeAt)}.`
      : `Trading dried up. The last trade was ${fmtDate(m.lastTradeAt)}.`,
    evidence: [
      ...(busiest ? [{ text: `Busiest day ${fmtDate(iso(busiest[0]))}`, receipt: x.candles!.receipt }] : []),
      ...(x.marketReceipt ? [{ text: "Last trade time", receipt: x.marketReceipt }] : []),
    ],
  };
}

/** A missing detail (rate limit, outage) should thin the certificate, not void it. */
async function optional<T>(p: Promise<T | null>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    console.warn("certificate detail skipped:", (e as Error).message);
    return null;
  }
}

/** Fetches everything a certificate needs. One token, about five calls, cached for hours. */
export async function certificateFor(mint: string, now = Date.now()): Promise<Certificate> {
  const { markets, receipts } = await getTokensMarket([mint]);
  const market = markets.get(mint) ?? null;
  const [info, pools, candles] = await Promise.all([
    market ? optional(getTokenInfo(mint)) : Promise.resolve(null),
    market ? optional(getTokenPools(mint)) : Promise.resolve(null),
    market ? optional(getDailyCandles(mint, market.topPool)) : Promise.resolve(null),
  ]);
  let liquidity: Inputs["liquidity"] = null;
  const mainPool = market?.launchpad?.migratedPool ?? market?.topPool ?? null;
  if (market && mainPool && cgMode() === "pro") {
    const ev = await optional(getLiquidityEvents(mainPool));
    if (ev) liquidity = { ...ev, pool: mainPool };
  }
  return writeCertificate({ mint, market, marketReceipt: receipts[0], info, pools, candles, liquidity, now });
}
