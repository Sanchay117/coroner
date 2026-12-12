// The loss record: one row per coin, plain CSV that opens in any spreadsheet or tax tool.

import { shownName, shownSymbol } from "./classify";
import type { Autopsy } from "./types";

const HEADERS = [
  "Coin",
  "Symbol",
  "Mint",
  "Status",
  "Why",
  "Amount held",
  "Average buy price (USD)",
  "Paid for amount held (USD)",
  "Could sell for today (USD)",
  "Realized on tokens bought (USD)",
  "Last trade (UTC)",
  "Liquidity (USD)",
  "Token account",
  "Deposit (SOL)",
  "Source",
];

function cell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = typeof v === "number" ? (Number.isFinite(v) ? String(Math.round(v * 1e6) / 1e6) : "") : v;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function lossRecordCsv(a: Autopsy): string {
  const rows = a.holdings
    .filter((h) => h.status !== "nft")
    .map((h) => [
      shownName(h.market?.name) || "Unknown",
      shownSymbol(h.market?.symbol) || "",
      h.mint,
      h.status,
      h.reason,
      h.uiAmount,
      h.trades?.avgBuyUsd ?? null,
      h.costHeldUsd,
      h.sellableUsd,
      h.trades?.realizedUsd ?? null,
      h.market?.lastTradeAt ?? "",
      h.market?.liquidityUsd ?? null,
      h.account,
      h.lamports / 1e9,
      a.mode === "pro" ? "CoinGecko API" : "CoinGecko public onchain API (GeckoTerminal)",
    ]);
  const s = a.summary;
  const footer = [
    [],
    ["Wallet", a.wallet],
    ["Examined (UTC)", a.examinedAt],
    ["Realized on tokens bought (USD)", s.realizedUsd],
    ["Paid for coins still held (USD)", s.costHeldUsd],
    ["Of which now dead or spam (USD)", s.costDeadUsd],
    ["Bought coins still held could sell for (USD)", s.valueBoughtUsd],
    ["Real result (USD)", s.realResultUsd],
    ["Everything held could sell for (USD)", s.valueHeldUsd],
    ["Sold with no recorded buy, not counted (USD)", s.unrecordedSoldUsd],
    ["Note", "The real result counts only tokens the wallet is recorded buying and leaves out SOL, stablecoins and staked SOL. Data by CoinGecko API. Not tax advice."],
  ];
  return [HEADERS, ...rows, ...footer].map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

export function lossRecordFilename(a: Autopsy): string {
  return `coroner-loss-record-${a.wallet.slice(0, 6)}-${a.examinedAt.slice(0, 10)}.csv`;
}
