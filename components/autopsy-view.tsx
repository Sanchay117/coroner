"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import Link from "next/link";
import { useDeferredValue, useMemo, useState } from "react";
import { netReturnLamports, packBurials, type BuryItem } from "@/lib/bury";
import { fmtDate, fmtSol, fmtUsd, RULES, shownName, shownSymbol, tradedRecently } from "@/lib/classify";
import { lossRecordCsv, lossRecordFilename } from "@/lib/csv";
import { SAMPLES } from "@/lib/samples";
import { TRADE_HISTORY_LIMIT, type Autopsy, type Holding, type Status } from "@/lib/types";
import { BurialTestBox } from "./burial-test";
import { ConnectButton, short } from "./connect-button";
import { LinkHint } from "./link-hint";
import { DataByCoinGecko } from "./site-chrome";
import { useBurial, type BurialState } from "./use-burial";

/** Any valid 32-byte hash: only used to measure transactions, never sent. */
const PLACEHOLDER_BLOCKHASH = "11111111111111111111111111111111";

/** Packs the ticked coins exactly as the burial will, to show the real transaction count and fees. */
function planBurial(wallet: string, hs: Holding[]): { txs: number; feeLamports: number } {
  if (hs.length === 0) return { txs: 0, feeLamports: 0 };
  const burials = packBurials(new PublicKey(wallet), hs.map(toItem), PLACEHOLDER_BLOCKHASH);
  const back = hs.reduce((s, h) => s + h.lamports, 0);
  return { txs: burials.length, feeLamports: back - netReturnLamports(burials) };
}

function quickCause(h: Holding): string {
  if (h.status === "empty") return "Empty account";
  if (!h.market) return "Never traded";
  if (h.impostor) return "Copycat";
  if (h.market.launchpad && !h.market.launchpad.completed) return "Stuck on its launchpad";
  if (h.market.liquidityUsd !== null && h.market.liquidityUsd < RULES.deadLiquidityUsd) return "Too little left to sell into";
  return "Stopped trading";
}

/** A count as people write it: 1,155, not 1155. */
const int = (x: number) => x.toLocaleString("en-US");

/** "59 coins and 162 empty accounts": coins and empty accounts are counted apart, never added up as coins. */
function countLabel(coins: number, empty: number): string {
  const c = `${int(coins)} ${coins === 1 ? "coin" : "coins"}`;
  const e = `${int(empty)} empty ${empty === 1 ? "account" : "accounts"}`;
  return coins > 0 && empty > 0 ? `${c} and ${e}` : coins > 0 ? c : empty > 0 ? e : "Nothing";
}

function splitCount(hs: Holding[]): { coins: number; empty: number } {
  const empty = hs.filter((h) => h.status === "empty").length;
  return { coins: hs.length - empty, empty };
}

/** A short fingerprint of the ticked accounts, so a burial test result is cleared when the ticks change. */
function selectionKey(hs: Holding[]): string {
  let x = 2166136261;
  for (const h of hs) {
    for (let i = 0; i < h.account.length; i++) {
      x ^= h.account.charCodeAt(i);
      x = Math.imul(x, 16777619);
    }
  }
  return `${hs.length}-${(x >>> 0).toString(36)}`;
}

function labelFor(hs: Holding[], account: string): string {
  const h = hs.find((x) => x.account === account);
  return (h && (shownSymbol(h.market?.symbol) || h.mint.slice(0, 4))) || `${account.slice(0, 4)}...`;
}

function toItem(h: Holding): BuryItem {
  return {
    account: h.account,
    mint: h.mint,
    program: h.program,
    amountRaw: h.amountRaw,
    decimals: h.decimals,
    lamports: h.lamports,
    label: shownSymbol(h.market?.symbol) || h.mint.slice(0, 4),
  };
}

export function AutopsyView({ autopsy, solPriceUsd }: { autopsy: Autopsy; solPriceUsd: number | null }) {
  const a = autopsy;
  const { publicKey } = useWallet();
  const { state, bury, reset } = useBurial();
  const buryable = useMemo(() => a.holdings.filter((h) => h.buryable), [a.holdings]);
  // Dead coins that traded this week are shown but not ticked: the owner decides on those.
  const recent = useMemo(() => new Set(buryable.filter((h) => tradedRecently(h, a.examinedAt)).map((h) => h.account)), [buryable, a.examinedAt]);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(buryable.filter((h) => !recent.has(h.account)).map((h) => h.account)));
  const [dialog, setDialog] = useState(false);

  const buried = useMemo(() => new Set(state.sent.filter((t) => t.status === "confirmed").flatMap((t) => t.accounts)), [state.sent]);
  const picked = useMemo(() => buryable.filter((h) => selected.has(h.account) && !buried.has(h.account)), [buryable, selected, buried]);
  const pickedLamports = picked.reduce((sum, h) => sum + h.lamports, 0);
  const deferredPicked = useDeferredValue(picked);
  const plan = useMemo(() => planBurial(a.wallet, deferredPicked), [a.wallet, deferredPicked]);
  const owner = publicKey?.toBase58() ?? null;
  const isOwner = owner === a.wallet;
  const pickedCount = splitCount(picked);
  const testKey = useMemo(() => selectionKey(picked), [picked]);

  const by = (st: Status[]) => a.holdings.filter((h) => st.includes(h.status));
  const dead = by(["dead"]);
  const spam = by(["spam"]);
  const copycats = spam.filter((h) => h.impostor);
  const noBuy = spam.filter((h) => !h.impostor);
  const dying = by(["dying"]);
  const alive = by(["alive"]);
  const empty = by(["empty"]);
  const stuck = a.holdings.filter((h) => h.status === "frozen" || h.status === "nft" || (BURYABLE_STATUSES.has(h.status) && !h.buryable));
  const coins = a.holdings.filter((h) => h.status !== "empty" && h.status !== "nft").length;
  const deadCount = dead.length + spam.length;
  // A wallet with no token accounts at all: nothing to examine, and with no trades a ledger of zeros says nothing.
  const holdsNothing = a.holdings.length === 0;
  const noTrades = a.tradeHistory.status === "none" || (a.tradeHistory.status === "read" && a.tradeHistory.coins === 0);

  function toggle(account: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(account)) next.delete(account);
      else next.add(account);
      return next;
    });
  }
  function setGroup(hs: Holding[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const h of hs) if (h.buryable) (on ? next.add(h.account) : next.delete(h.account));
      return next;
    });
  }

  function downloadCsv() {
    const blob = new Blob([lossRecordCsv(a)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = lossRecordFilename(a);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 sm:px-6">
      {/* Findings */}
      <section className="settle pt-8 sm:pt-12">
        <p className="label flex flex-wrap gap-x-3 gap-y-1">
          <span>Examination of wallet {short(a.wallet, 4)}</span>
          <span aria-hidden="true">·</span>
          <span>{new Date(a.examinedAt).toUTCString().replace(" GMT", " UTC")}</span>
        </p>
        <h1 className="mt-3 max-w-[22ch] font-display text-[38px] leading-[1.05] sm:text-[54px]">
          {holdsNothing ? "This wallet holds no coins." : deadCount === 0 ? "No dead coins in this wallet." : `${int(deadCount)} of ${int(coins)} coins in this wallet are dead.`}
        </h1>
        {holdsNothing && (
          <p className="mt-3 max-w-[60ch] text-[16.5px] leading-relaxed text-ink-soft">
            Coroner looks for dead coins, and for empty accounts that still hold a deposit. This wallet has neither
            {noTrades ? ", and CoinGecko has no trading record for it." : "."}{" "}
            <Link className="link text-ink" href={`/w/${SAMPLES[0].address}`}>
              See a wallet full of dead coins
            </Link>
          </p>
        )}
        <p className="mt-3 max-w-[60ch] text-[16.5px] leading-relaxed text-ink-soft">
          {dying.length > 0 && `${int(dying.length)} more ${dying.length === 1 ? "is" : "are"} dying. `}
          {alive.length > 0 && `${int(alive.length)} ${alive.length === 1 ? "is" : "are"} alive. `}
          {empty.length > 0 && `${int(empty.length)} empty account${empty.length === 1 ? " still holds" : "s still hold"} a deposit. `}
          {copycats.length > 0 && `${int(copycats.length)} of the dead ${copycats.length === 1 ? "is a copycat" : "are copycats"}. `}
          {noBuy.length > 0 && `${int(noBuy.length)} of the dead ${noBuy.length === 1 ? "has" : "have"} no buy on record.`}
        </p>
      </section>

      {!(holdsNothing && noTrades) && (
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <Ledger a={a} />
        {/* The burial card */}
        <section className="sheet self-start">
          <div className="sheet-frame">
            <div className="sheet-body p-5">
              <p className="label">The burial</p>
              {buryable.length === 0 ? (
                <p className="mt-2 text-[15px] leading-relaxed">Nothing here can be buried. Coroner only buries dead coins and empty accounts.</p>
              ) : (
                <>
                  <p className="mt-2 font-display text-[30px] leading-tight">{countLabel(pickedCount.coins, pickedCount.empty)} ticked</p>
                  <dl className="mt-3 space-y-1.5 font-mono text-[14px]">
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-soft">Deposits that come back</dt>
                      <dd>
                        {fmtSol(pickedLamports)} SOL{solPriceUsd ? <span className="text-ink-faint"> ({fmtUsd((pickedLamports / 1e9) * solPriceUsd)})</span> : null}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-soft">Network fees</dt>
                      <dd>{fmtSol(plan.feeLamports)} SOL</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-ink-soft">Transactions</dt>
                      <dd>
                        {plan.txs}, approved together
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4">
                    {isOwner ? (
                      <button type="button" className="btn btn-stamp w-full" disabled={picked.length === 0 || state.stage !== "idle"} onClick={() => setDialog(true)}>
                        {pickedCount.coins > 0 && pickedCount.empty > 0
                          ? `Bury ${int(pickedCount.coins)}, close ${int(pickedCount.empty)}`
                          : pickedCount.empty > 0
                            ? `Close ${countLabel(0, pickedCount.empty)}`
                            : `Bury ${countLabel(pickedCount.coins, 0)}`}
                      </button>
                    ) : (
                      <div className="space-y-3">
                        {owner ? (
                          <p className="rounded-[3px] bg-paper px-3 py-2.5 text-[14px] leading-snug text-ink-soft">
                            You&apos;re connected as {short(owner)}. Only the owner can bury these coins.{" "}
                            <Link className="link text-ink" href={`/w/${owner}`}>
                              Examine your own wallet
                            </Link>
                          </p>
                        ) : (
                          <div className="space-y-2">
                            <ConnectButton className="w-full" label="Connect this wallet to bury" />
                            <p className="text-[12.5px] leading-snug text-ink-faint">Only the owner of {short(a.wallet)} can bury its coins.</p>
                          </div>
                        )}
                        {picked.length > 0 && <BurialTestBox key={testKey} wallet={a.wallet} items={() => picked.map(toItem)} />}
                      </div>
                    )}
                  </div>
                </>
              )}
              <button type="button" className="btn btn-line mt-3 w-full" onClick={downloadCsv}>
                Download loss record (CSV)
              </button>
              <p className="mt-2 text-[12px] leading-snug text-ink-faint">One row per coin: what was paid, what it can sell for, why it died. Not tax advice.</p>
            </div>
          </div>
        </section>
      </div>
      )}

      {a.notes.length > 0 && (
        <div className="mt-6 space-y-1 rounded-[3px] border border-dashed border-rule-strong px-4 py-3 text-[13.5px] text-ink-soft">
          {a.notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}

      <Group
        title="Dead"
        count={dead.length}
        hint="No trade in any of its pools for 30 days, or under $100 of liquidity left. Tap a tag's eyelet to put it in the burial or leave it out. A coin that traded this week starts left out."
        holdings={dead}
        onAll={(on) => setGroup(dead, on)}
      >
        <TagGrid holdings={dead} selected={selected} buried={buried} recent={recent} toggle={toggle} wallet={a.wallet} />
      </Group>
      <Group
        title="Copycats"
        count={copycats.length}
        hint="Dead coins that look like another: the symbol of one of Solana's top coins on CoinGecko without being that coin, or hidden characters in the name."
        holdings={copycats}
        onAll={(on) => setGroup(copycats, on)}
      >
        <TagGrid holdings={copycats} selected={selected} buried={buried} recent={recent} toggle={toggle} wallet={a.wallet} />
      </Group>
      <Group
        title="No buy on record"
        count={noBuy.length}
        hint="Dead coins CoinGecko has no record of this wallet buying: airdrops, transfers in, or buys it missed. They cost nothing on record."
        holdings={noBuy}
        onAll={(on) => setGroup(noBuy, on)}
      >
        <TagGrid holdings={noBuy} selected={selected} buried={buried} recent={recent} toggle={toggle} wallet={a.wallet} />
      </Group>
      <Group
        title="Empty accounts"
        count={empty.length}
        hint="Nothing left in them, but each still holds its deposit. Closing one doesn't stop the wallet receiving that coin again later."
        holdings={empty}
        onAll={(on) => setGroup(empty, on)}
      >
        <TagGrid holdings={empty} selected={selected} buried={buried} recent={recent} toggle={toggle} wallet={a.wallet} />
      </Group>
      <Group title="Dying" count={dying.length} hint="Still trading, but thinly. Sell while you can; Coroner never buries these.">
        <Rows holdings={dying} />
      </Group>
      <Group title="Alive" count={alive.length} hint="Trading with enough liquidity to sell.">
        <Rows holdings={alive} />
      </Group>
      <Group
        title="Can't be buried"
        count={stuck.length}
        hint="Frozen by their creator, collectibles, accounts someone else controls, or coins Coroner couldn't check in full this time."
      >
        <Rows holdings={stuck} showBlocker />
      </Group>

      <details className="mt-14 border-t border-rule pt-5">
        <summary className="label cursor-pointer">Receipts for this examination</summary>
        <ul className="mt-3 space-y-2 text-[12.5px]">
          {Object.entries(a.receipts).map(([k, r]) => (
            <li key={k}>
              <code className="break-all font-mono">{r.endpoint}</code>
              <span className="block text-ink-faint">
                {r.source}, fetched {new Date(r.fetchedAt).toUTCString().replace(" GMT", " UTC")}
              </span>
            </li>
          ))}
        </ul>
        <DataByCoinGecko className="mt-4 text-[13px]" />
      </details>

      {dialog && (
        <BurialDialog
          state={state}
          picked={picked}
          holdings={a.holdings}
          lamports={pickedLamports}
          txs={plan.txs}
          onConfirm={() => bury(picked.map(toItem))}
          onClose={() => {
            setDialog(false);
            if (state.stage === "done" || state.stage === "failed") reset();
          }}
        />
      )}
    </div>
  );
}

const BURYABLE_STATUSES: ReadonlySet<Status> = new Set(["dead", "spam", "empty"]);

/** Why the money lines are missing, in one plain sentence. */
function noCostReason(a: Autopsy): string {
  const h = a.tradeHistory;
  switch (h?.status) {
    case "off":
      return "Coroner reads purchase prices from CoinGecko's wallet data, part of its paid API. This copy is running on the free public API, so it can show what died and why, but not what it cost.";
    case "partial":
      return `This wallet has traded ${h.coins.toLocaleString("en-US")} different coins. Coroner adds up a trade history only when it can read all of it (up to ${TRADE_HISTORY_LIMIT.toLocaleString("en-US")} coins), so it shows what died and why, but not what it cost. Wallets that trade this much are usually bots.`;
    case "failed":
      return "CoinGecko's trade history for this wallet didn't load this time. Reload in a minute to see what the coins cost.";
    default:
      return "CoinGecko has no trading record for this wallet, so what its coins cost is unknown. They may have arrived as transfers or airdrops.";
  }
}

function NotOnRecord({ reason, valueHeldUsd }: { reason: string; valueHeldUsd: number }) {
  return (
    <section className="sheet self-start">
      <div className="sheet-frame">
        <div className="sheet-body p-5">
          <p className="label">The real result</p>
          <p className="mt-2 font-display text-[26px] leading-tight">What these coins cost: not on record.</p>
          <p className="mt-2 max-w-[56ch] text-[14.5px] leading-relaxed text-ink-soft">{reason}</p>
          <p className="mt-3 font-mono text-[14px]">
            Could sell for today: <strong>{fmtUsd(valueHeldUsd)}</strong>
          </p>
        </div>
      </div>
    </section>
  );
}

function Ledger({ a }: { a: Autopsy }) {
  const s = a.summary;
  if (s.realizedUsd === null || s.costHeldUsd === null || s.valueBoughtUsd === null || s.realResultUsd === null) {
    return <NotOnRecord reason={noCostReason(a)} valueHeldUsd={s.valueHeldUsd} />;
  }
  const unsold = s.realizedUsd - s.realResultUsd;
  // Tokens with no recorded buy, left out of the result above because their cost is unknown.
  const leftOutSold = s.unrecordedSoldUsd ?? 0;
  const leftOutHeld = Math.max(0, s.valueHeldUsd - s.valueBoughtUsd);
  const leftOut = [leftOutSold > 0.005 ? `${fmtUsd(leftOutSold)} sold` : null, leftOutHeld > 0.005 ? `${fmtUsd(leftOutHeld)} still held` : null].filter(Boolean);
  const counted = Math.abs(s.realizedUsd) + s.valueBoughtUsd + s.costHeldUsd;
  const uncounted = leftOutSold + leftOutHeld;
  // Nothing bought on record but plenty moved: a "real result" of $0 would say nothing true.
  if (counted < 1 && uncounted >= 1) {
    return (
      <NotOnRecord
        reason={`CoinGecko has no record of this wallet buying the coins it sold or still holds (${fmtUsd(uncounted)} of them), so what they cost is unknown. They came in by transfer, by airdrop, or through buys CoinGecko doesn't record.`}
        valueHeldUsd={s.valueHeldUsd}
      />
    );
  }
  const mostlyUncounted = uncounted > 10 * counted;
  return (
    <section className="sheet self-start">
      <div className="sheet-frame">
        <div className="sheet-body p-5">
          <p className="label">The real result</p>
          <table className="mt-3 w-full font-mono text-[14.5px]">
            <tbody>
              <tr className="row">
                <td className="py-2 pr-3 text-ink-soft">Profit or loss on coins already sold</td>
                <td className="py-2 text-right">{fmtUsd(s.realizedUsd, { signed: true })}</td>
              </tr>
              <tr className="row">
                <td className="py-2 pr-3 text-ink-soft">What the coins still held could sell for</td>
                <td className="py-2 text-right">
                  {s.valueBoughtUsd > 0.005 && "+"}
                  {fmtUsd(s.valueBoughtUsd)}
                </td>
              </tr>
              <tr className="row">
                <td className="py-2 pr-3 text-ink-soft">What was paid for the coins still held</td>
                <td className="py-2 text-right">
                  {s.costHeldUsd > 0.005 && "-"}
                  {fmtUsd(s.costHeldUsd)}
                </td>
              </tr>
              <tr>
                <td className="pt-3 pr-3 font-sans text-[13px] font-bold uppercase tracking-[0.08em]">Real result</td>
                <td className={`pt-3 text-right font-display text-[30px] ${s.realResultUsd < 0 ? "text-stamp" : "text-alive"}`}>{fmtUsd(s.realResultUsd, { signed: true })}</td>
              </tr>
            </tbody>
          </table>
          {mostlyUncounted && (
            <p className="mt-2 text-[13.5px] leading-snug text-stamp">
              Most of what this wallet traded came in without a recorded buy ({fmtUsd(uncounted)}), so this result covers only a small part of it.
            </p>
          )}
          {leftOut.length > 0 && (
            <p className="mt-1 text-right font-mono text-[12.5px] text-ink-faint">
              Not counted, no buy on record:{" "}
              {leftOut.map((x, i) => (
                <span key={i}>
                  {i > 0 && " "}
                  <span className="whitespace-nowrap">
                    {i > 0 && "· "}
                    {x}
                  </span>
                </span>
              ))}
            </p>
          )}
          <p className="mt-3 text-[13.5px] leading-relaxed text-ink-soft">
            Realized profit alone says {fmtUsd(s.realizedUsd, { signed: true })}.{" "}
            {unsold > 0.005 ? (
              <>
                Counting the coins never sold changes that by {fmtUsd(-unsold, { signed: true })}
                {(s.costDeadUsd ?? 0) > 0.005 ? <>, and {fmtUsd(s.costDeadUsd)} of it went into coins that are now dead</> : null}.
              </>
            ) : s.costHeldUsd < 0.005 ? (
              // Said outright, or a judge sees the same figure twice and wonders what the real result added.
              <>The real result is the same, because none of the coins it still holds has a recorded buy.</>
            ) : null}
          </p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
            Added up from CoinGecko&apos;s record of every coin this wallet traded. Only tokens with a recorded buy count: tokens that came in another way (a transfer, an airdrop, or a buy that isn&apos;t on record) have no known cost. SOL, stablecoins and staked SOL are left out.
          </p>
        </div>
      </div>
    </section>
  );
}

function Group({
  title,
  count,
  hint,
  holdings,
  onAll,
  children,
}: {
  title: string;
  count: number;
  hint: string;
  holdings?: Holding[];
  onAll?: (on: boolean) => void;
  children: React.ReactNode;
}) {
  if (count === 0) return null;
  const canPick = onAll && holdings?.some((h) => h.buryable);
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink pb-2">
        <div>
          <h2 className="font-display text-[28px] leading-none">
            {title} <span className="font-mono text-[18px] text-ink-faint">{int(count)}</span>
          </h2>
          <p className="mt-1.5 text-[13.5px] text-ink-soft">{hint}</p>
        </div>
        {canPick && (
          <div className="flex gap-3 text-[13px]">
            <button type="button" className="link" onClick={() => onAll!(true)}>
              Tick all
            </button>
            <button type="button" className="link" onClick={() => onAll!(false)}>
              Untick all
            </button>
          </div>
        )}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function TagGrid({
  holdings,
  selected,
  buried,
  recent,
  toggle,
  wallet,
}: {
  holdings: Holding[];
  selected: Set<string>;
  buried: Set<string>;
  /** Dead coins that traded this week: never ticked for the owner. */
  recent: Set<string>;
  toggle: (a: string) => void;
  wallet: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? holdings : holdings.slice(0, 48);
  return (
    <>
      {/* grid-cols-1 caps the phone column at the screen width; left implicit, it grew to fit the
          longest coin name on one line and the whole page scrolled sideways. */}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((h) => {
          const isBuried = buried.has(h.account);
          const isEmpty = h.status === "empty";
          const name = shownName(h.market?.name) || (isEmpty ? `Mint ${h.mint.slice(0, 4)}...${h.mint.slice(-4)}` : "Unknown coin");
          const symbol = shownSymbol(h.market?.symbol) || h.mint.slice(0, 4);
          const pickable = h.buryable && !isBuried;
          const picked = pickable && selected.has(h.account);
          const pickId = `pick-${h.account}`;
          const certHref = `/c/${h.mint}?w=${wallet}`;
          const liq = h.market?.liquidityUsd ?? null;
          // A coin dead for want of trades has its pools priced at a trade long past, so its liquidity
          // figure would only mislead. It is shown when running out of liquidity is what killed it.
          const facts = isEmpty
            ? `deposit ${fmtSol(h.lamports)} SOL`
            : [liq !== null && liq < RULES.deadLiquidityUsd ? `liquidity ${fmtUsd(liq)}` : null, h.costHeldUsd !== null ? `paid ${fmtUsd(h.costHeldUsd)}` : null]
                .filter(Boolean)
                .join(" · ");
          const title = (
            <>
              <p className="truncate font-mono text-[16px] font-bold leading-tight">{symbol}</p>
              {/* Only the name gives way to an ellipsis; the copycat label always shows. */}
              <p className="flex min-w-0 items-baseline gap-1 text-[12.5px] text-ink-soft">
                <span className="truncate">{name}</span>
                {h.impostor && <span className="shrink-0 font-semibold text-stamp">copycat</span>}
              </p>
            </>
          );
          return (
            <li key={h.account} data-picked={picked ? "true" : undefined} className={`tag ${h.buryable ? "" : "tag-dim"} ${isBuried ? "opacity-90" : ""}`}>
              {/* The eyelet doubles as the tick: tapping it ticks the box. */}
              {pickable && <label htmlFor={pickId} className="tag-pick" title={picked ? "In the burial: tap to leave it out" : "Left out: tap to add it"} aria-hidden="true" />}
              {isBuried && (
                <span className="pointer-events-none absolute right-3 top-1/2 z-10 -translate-y-1/2 -rotate-[8deg]" aria-hidden="true">
                  <span className="stamp stamp-slam text-[20px]">Buried</span>
                </span>
              )}
              <div className="flex items-start justify-between gap-2">
                {isEmpty ? (
                  <div className="min-w-0">{title}</div>
                ) : (
                  <Link href={certHref} prefetch={false} className="min-w-0 hover:underline" aria-label={`Death certificate for ${name}`}>
                    {title}
                  </Link>
                )}
                {pickable && (
                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.1em]">
                    <input
                      id={pickId}
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--color-stamp)]"
                      aria-label={isEmpty ? `Close empty account: ${name}` : `Bury ${name}`}
                      checked={picked}
                      onChange={() => toggle(h.account)}
                    />
                    {isEmpty ? "Close" : "Bury"}
                  </label>
                )}
              </div>
              <p className="mt-2 font-mono text-[12.5px] leading-snug">
                <span className="font-bold uppercase">{quickCause(h)}</span>
                {!isEmpty && h.market?.lastTradeAt && <> · last trade {fmtDate(h.market.lastTradeAt)}</>}
              </p>
              {facts && <p className="mt-0.5 font-mono text-[12px] text-ink-soft">{facts}</p>}
              {pickable && recent.has(h.account) && (
                <p className="mt-1 text-[12.5px] leading-snug text-ink-soft">Traded this week, so it starts left out. Tick it to bury it anyway.</p>
              )}
              {!isEmpty && (
                <Link href={certHref} className="link mt-2 inline-block text-[12.5px] font-semibold" prefetch={false}>
                  Death certificate
                  <LinkHint />
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {holdings.length > shown.length && (
        <button type="button" className="btn btn-line mt-4" onClick={() => setAll(true)}>
          Show all {int(holdings.length)}
        </button>
      )}
    </>
  );
}

function Rows({ holdings, showBlocker = false }: { holdings: Holding[]; showBlocker?: boolean }) {
  return (
    <ul className="divide-y divide-rule border-b border-rule">
      {holdings.map((h) => (
        <li key={h.account} className="grid gap-1 py-3 sm:grid-cols-[1.2fr_1fr_1fr] sm:items-center sm:gap-4">
          <div className="min-w-0">
            <p className="truncate font-mono text-[15px] font-bold">
              {shownSymbol(h.market?.symbol) || h.mint.slice(0, 4)} <span className="font-sans text-[13px] font-normal text-ink-soft">{shownName(h.market?.name)}</span>
            </p>
          </div>
          <p className="text-[13.5px] text-ink-soft">{showBlocker ? (h.closeBlocker ?? h.reason) : h.reason}</p>
          <p className="font-mono text-[13px] sm:text-right">
            {h.sellableUsd > 0 && <>sells for {fmtUsd(h.sellableUsd)} </>}
            {h.market && (
              <a className="link ml-1 font-sans text-[12.5px]" href={`https://www.geckoterminal.com/solana/tokens/${h.mint}`} target="_blank" rel="noreferrer">
                market
              </a>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}

function BurialDialog({
  state,
  picked,
  holdings,
  lamports,
  txs,
  onConfirm,
  onClose,
}: {
  state: BurialState;
  picked: Holding[];
  holdings: Holding[];
  lamports: number;
  txs: number;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const busy = state.stage === "checking" || state.stage === "signing" || state.stage === "sending";
  const confirmed = state.sent.filter((t) => t.status === "confirmed");
  const returned = confirmed.reduce((s, t) => s + t.lamports, 0);
  const buriedAccounts = new Set(confirmed.flatMap((t) => t.accounts));
  const done = splitCount(holdings.filter((h) => buriedAccounts.has(h.account)));
  const order = splitCount(picked);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4" role="dialog" aria-modal="true" aria-labelledby="burial-title">
      <div className="sheet w-full max-w-lg">
        <div className="sheet-frame">
          <div className="sheet-body max-h-[85dvh] overflow-y-auto p-5 sm:p-6">
            {state.stage === "done" ? (
              <>
                <span className="stamp stamp-slam inline-block -rotate-[6deg] text-[34px]">Buried</span>
                <h2 id="burial-title" className="mt-5 font-display text-[30px] leading-tight">
                  {countLabel(done.coins, done.empty)} buried.
                </h2>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{fmtSol(returned)} SOL came back to this wallet. The burial is now part of the Cemetery.</p>
                {state.skipped.length > 0 && (
                  <div className="mt-3 rounded-[3px] bg-paper px-3 py-2 text-[13px] leading-snug text-ink-soft">
                    <p className="font-semibold text-ink">
                      {state.skipped.length} left out, still in the wallet:
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {state.skipped.slice(0, 5).map((s) => (
                        <li key={s.account}>
                          {labelFor(picked, s.account)}: {s.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <ul className="mt-4 space-y-1 font-mono text-[13px]">
                  {state.sent.map((t) => (
                    <li key={t.signature}>
                      <a className="link" href={`https://solscan.io/tx/${t.signature}`} target="_blank" rel="noreferrer">
                        {t.signature.slice(0, 10)}...
                      </a>{" "}
                      <span className={t.status === "confirmed" ? "text-alive" : "text-stamp"}>{t.status === "confirmed" ? "confirmed" : `failed: ${t.error}`}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link href="/cemetery" className="btn btn-ink">
                    See the Cemetery
                  </Link>
                  <button type="button" className="btn btn-line" onClick={onClose}>
                    Close
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="label">Burial order</p>
                <h2 id="burial-title" className="mt-2 font-display text-[30px] leading-tight">
                  Bury {countLabel(order.coins, order.empty)}?
                </h2>
                <ul className="mt-4 space-y-2.5 text-[15px] leading-relaxed">
                  {order.coins > 0 && (
                    <li>
                      <strong>Burns what is left</strong> of each coin. Nobody is buying them, so they are worth nothing to you.
                    </li>
                  )}
                  <li>
                    <strong>Closes each account.</strong> The deposits, {fmtSol(lamports)} SOL in all, come back to this wallet.
                  </li>
                  <li>
                    <strong>One approval.</strong> Your wallet will show {txs} transaction{txs === 1 ? "" : "s"} to approve together.
                  </li>
                  <li>
                    <strong>It can&apos;t be undone.</strong> A buried coin is gone from your wallet for good.
                  </li>
                </ul>
                <p className="mt-4 max-h-24 overflow-y-auto rounded-[3px] bg-paper px-3 py-2 font-mono text-[12.5px] leading-relaxed text-ink-soft">
                  {picked.map((h) => shownSymbol(h.market?.symbol) || h.mint.slice(0, 4)).join(", ")}
                </p>
                {state.message && (
                  <p className={`mt-4 text-[14.5px] leading-snug ${state.stage === "failed" ? "text-stamp" : "text-ink"}`} role="status">
                    {busy && <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-stamp align-middle" />}
                    {state.message}
                    {state.stage === "sending" && (
                      <span className="block font-mono text-[13px] text-ink-soft">
                        {confirmed.length} of {state.txCount} confirmed
                      </span>
                    )}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap gap-3">
                  <button type="button" className="btn btn-stamp" disabled={busy || picked.length === 0} onClick={onConfirm}>
                    {state.stage === "failed" ? "Try again" : busy ? "Working..." : "Approve in wallet"}
                  </button>
                  <button type="button" className="btn btn-line" onClick={onClose} disabled={state.stage === "signing" || state.stage === "sending"}>
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
