// The death certificate. Part I and Part II follow the WHO international form of medical
// certificate of cause of death; every fact carries a numbered receipt for the call behind it.

import { certificateNumber, fmtPct, type Certificate, type Evidence } from "@/lib/certificate";
import { fmtDate, fmtPrice, fmtUsd, RULES } from "@/lib/classify";
import type { Receipt } from "@/lib/types";
import { DataByCoinGecko } from "./site-chrome";
import { Pulse } from "./pulse";

export interface HolderLine {
  wallet: string;
  amount: number;
  symbol: string;
  paidUsd: number | null;
  avgBuyUsd: number | null;
  sellableUsd: number;
  /** The wallet's CoinGecko trade history: where "paid" comes from. */
  paidReceipt?: Receipt | null;
}

const PART_I = ["(a)", "(b)", "(c)", "(d)"];
const DAY = 86_400_000;

function receiptIndex(c: Certificate, holder?: HolderLine | null): Map<string, number> {
  const idx = new Map<string, number>();
  const add = (r?: Receipt | null) => {
    if (r && !idx.has(r.endpoint)) idx.set(r.endpoint, idx.size + 1);
  };
  const ev = (e: Evidence | null | undefined) => add(e?.receipt);
  ev(c.born.evidence);
  ev(c.died.evidence);
  ev(c.lastTrade.evidence);
  ev(c.peak?.evidence);
  ev(c.liquidityEvidence);
  add(holder?.paidReceipt);
  c.chain.forEach((l) => l.evidence.forEach(ev));
  c.complications.forEach(ev);
  c.cause.evidence.forEach(ev);
  c.receipts.forEach(add);
  return idx;
}

/** A numbered link to the receipt behind a fact. On the home page's short certificate it opens the full one. */
function Ref({ e, idx, base = "" }: { e?: Evidence | null; idx: Map<string, number>; base?: string }) {
  if (!e?.receipt) return null;
  const n = idx.get(e.receipt.endpoint);
  return (
    <a href={`${base}#receipt-${n}`} className="ml-0.5 align-super font-sans text-[10px] font-bold text-stamp no-underline" title={e.text}>
      [{n}]
    </a>
  );
}

function EvidenceLink({ e, idx, base }: { e: Evidence; idx: Map<string, number>; base: string }) {
  if (e.link) {
    return (
      <a href={e.link} target="_blank" rel="noreferrer" className="link ml-1 font-sans text-[12px] text-stamp">
        {e.linkText ?? "view transaction"}
      </a>
    );
  }
  return <Ref e={e} idx={idx} base={base} />;
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`row px-4 py-3 sm:px-5 ${className}`}>
      <p className="label">{label}</p>
      <div className="typed mt-1 text-[15.5px] leading-snug">{children}</div>
    </div>
  );
}

export function CertificateView({ cert, holder, compact = false }: { cert: Certificate; holder?: HolderLine | null; compact?: boolean }) {
  const idx = receiptIndex(cert, holder);
  const c = cert;
  // The short certificate has no receipts list of its own, so its footnotes open the full certificate.
  const base = compact ? `/c/${c.mint}` : "";
  const allReceipts = holder?.paidReceipt ? [...c.receipts, holder.paidReceipt] : c.receipts;
  // Dead for want of trades, not liquidity: what its pools hold is priced at a trade long past.
  const deadByDays = c.deceased && c.liquidityUsd !== null && c.liquidityUsd >= RULES.deadLiquidityUsd;
  const ageDays = c.deceased ? c.livedDays : c.born.at ? Math.max(0, Math.round((Date.parse(c.issuedAt) - Date.parse(c.born.at)) / DAY)) : null;
  return (
    <article className="sheet settle" aria-label={c.deceased ? `Death certificate for ${c.name}` : `Coroner's examination of ${c.name}`}>
      <div className="sheet-frame">
        <div className="sheet-body">
          {/* Heading */}
          <header className="row px-4 pb-4 pt-5 sm:px-5">
            <p className="label">{c.deceased ? "Cause of death, as found by Coroner from CoinGecko data" : "Examined by Coroner from CoinGecko data"}</p>
            <h2 className="mt-1.5 font-display text-[30px] leading-none tracking-[0.02em] sm:text-[36px]">{c.deceased ? "Certificate of Death" : "No Death to Certify"}</h2>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="whitespace-nowrap font-mono text-[12px] leading-relaxed text-ink-soft sm:text-[12.5px]">
                <div>No. {certificateNumber(c.mint)}</div>
                <div>Issued {fmtDate(c.issuedAt)}</div>
              </div>
              <span
                className={`stamp stamp-slam ml-auto mr-1 shrink-0 -rotate-[7deg] text-[17px] sm:text-[23px] ${c.deceased ? "" : c.dying ? "text-ink-soft" : "text-alive"}`}
                style={{ animationDelay: "0.55s" }}
              >
                {c.deceased ? "Deceased" : c.dying ? "Dying" : "Alive"}
              </span>
            </div>
          </header>

          {holder && (
            <div className="row bg-manila/45 px-4 py-3 sm:px-5">
              <p className="label">Held by {holder.wallet.slice(0, 4)}...{holder.wallet.slice(-4)}</p>
              <p className="typed mt-1 text-[15px]">
                {holder.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })} {holder.symbol}
                {holder.paidUsd !== null && (
                  <>
                    {" "}
                    · paid {fmtUsd(holder.paidUsd)}
                    {holder.avgBuyUsd !== null && <> (avg {fmtPrice(holder.avgBuyUsd)})</>}
                    <Ref e={holder.paidReceipt ? { text: "What this wallet paid, from its CoinGecko trade history", receipt: holder.paidReceipt } : null} idx={idx} base={base} />
                  </>
                )}{" "}
                · can sell for {fmtUsd(holder.sellableUsd)}
                <Ref e={c.liquidityEvidence} idx={idx} base={base} />
              </p>
            </div>
          )}

          {/* Particulars */}
          <div className="grid sm:grid-cols-2">
            <Field label={c.deceased ? "Name of deceased" : "Name"} className="sm:border-r sm:border-rule">
              <span className="flex items-center gap-2.5">
                {c.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.image} alt="" width={28} height={28} className="h-7 w-7 rounded-full grayscale" loading="lazy" />
                ) : (
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-paper-deep text-[11px] text-ink-faint">?</span>
                )}
                <span className="min-w-0">
                  <span className="font-bold">{c.name}</span> <span className="text-ink-soft">({c.symbol})</span>
                </span>
              </span>
            </Field>
            <Field label="Mint address">
              <a className="link break-all text-[13.5px]" href={`https://solscan.io/token/${c.mint}`} target="_blank" rel="noreferrer">
                {c.mint}
              </a>
            </Field>
            <Field label="Date and place of birth" className="sm:border-r sm:border-rule">
              {c.born.at ? (
                <>
                  {fmtDate(c.born.at)}, {c.born.where ?? "unknown exchange"}
                  <Ref e={c.born.evidence} idx={idx} base={base} />
                </>
              ) : (
                "Not on record"
              )}
            </Field>
            <Field label={c.deceased ? "Date of death (last trade)" : "Last trade"}>
              {c.deceased ? fmtDate(c.died.at) : c.lastTrade.at ? fmtDate(c.lastTrade.at) : "Still trading"}
              <Ref e={c.deceased ? c.died.evidence : c.lastTrade.evidence} idx={idx} base={base} />
            </Field>
            {!compact && (
              <>
                <Field label={c.deceased ? "Age at death" : "Age"} className="sm:border-r sm:border-rule">
                  {ageDays !== null ? `${ageDays} day${ageDays === 1 ? "" : "s"}` : "unknown"}
                  {ageDays !== null && (
                    <>
                      <Ref e={c.born.evidence} idx={idx} base={base} />
                      {c.deceased && <Ref e={c.died.evidence} idx={idx} base={base} />}
                    </>
                  )}
                </Field>
                <Field label="Highest price">
                  {c.peak ? (
                    <>
                      {fmtPrice(c.peak.priceUsd)} on {fmtDate(c.peak.at)}
                      <Ref e={c.peak.evidence} idx={idx} base={base} />
                      {/* For a dead coin the "price now" is its last trade, so say so: "down 1%" beside "can sell for $0" reads as a contradiction. */}
                      {c.downFromPeakPct !== null && (
                        <span className="text-ink-soft"> · {c.deceased ? `last traded ${fmtPct(c.downFromPeakPct)} lower` : `now down ${fmtPct(c.downFromPeakPct)}`}</span>
                      )}
                    </>
                  ) : (
                    "No price history"
                  )}
                </Field>
              </>
            )}
          </div>

          {/* Pulse */}
          <section className="row px-4 py-4 sm:px-5">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <p className="label">Pulse: trading volume over its life</p>
              <p className="text-right font-mono text-[11.5px] text-ink-faint">
                {deadByDays ? <>pools hold {fmtUsd(c.liquidityUsd)} at its last price</> : <>liquidity left {fmtUsd(c.liquidityUsd)}</>}
                <Ref e={c.liquidityEvidence} idx={idx} base={base} />
              </p>
            </div>
            <Pulse chart={c.chart} bornAt={c.born.at} diedAt={c.died.at} endAt={c.issuedAt} deceased={c.deceased} busiest={c.busiestDay} height={compact ? 110 : 132} compact={compact} />
          </section>

          {/* Cause of death. A coin that still trades has none: its finding below says what Coroner saw. */}
          {c.deceased && (
          <section className="row px-4 py-4 sm:px-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="label">Cause of death</p>
              {!compact && <p className="label hidden sm:block">Interval from onset to death</p>}
            </div>
            {c.chain.length > 0 ? (
              <>
                <p className="mt-3 text-[12px] font-semibold text-ink-soft">I. The chain that led to death, most immediate first</p>
                <ol className="mt-1.5">
                  {c.chain.map((l, i) => (
                    <li key={i} className="grid grid-cols-[2.2rem_1fr] gap-x-2 border-b border-dotted border-rule-strong py-2 last:border-0 sm:grid-cols-[2.2rem_1fr_9rem]">
                      <span className="font-mono text-[13px] text-ink-faint">{PART_I[i]}</span>
                      <span className="typed text-[14.5px] leading-snug">
                        {i > 0 && <span className="text-ink-faint">due to: </span>}
                        {l.text}
                        {l.evidence.map((e, j) => (
                          <EvidenceLink key={j} e={e} idx={idx} base={base} />
                        ))}
                      </span>
                      <span className="col-start-2 font-mono text-[12.5px] text-ink-soft sm:col-start-3 sm:text-right">{l.interval}</span>
                    </li>
                  ))}
                </ol>
                {!compact && (
                  <>
                    <p className="mt-4 text-[12px] font-semibold text-ink-soft">II. Other conditions that contributed</p>
                    {c.complications.length ? (
                      <ul className="mt-1.5 space-y-1.5">
                        {c.complications.map((e, i) => (
                          <li key={i} className="typed text-[14.5px] leading-snug">
                            {e.text}
                            <EvidenceLink e={e} idx={idx} base={base} />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="typed mt-1.5 text-[14.5px] text-ink-soft">None on record.</p>
                    )}
                  </>
                )}
              </>
            ) : (
              <p className="typed mt-2 text-[15px]">{c.cause.detail}</p>
            )}
          </section>
          )}

          {/* Underlying cause: the one line people take away */}
          <section className="row bg-paper/70 px-4 py-4 sm:px-5">
            <p className="label">{c.deceased ? "Underlying cause" : "Finding"}</p>
            <p className="mt-1 font-display text-[26px] leading-tight sm:text-[30px]">{c.cause.title}</p>
            {(!compact || !c.deceased) && <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-relaxed text-ink-soft">{c.cause.detail}</p>}
          </section>

          {/* Receipts */}
          <footer className="px-4 py-4 sm:px-5">
            {!compact && (
              <>
                <p className="label">Receipts</p>
                <ol className="mt-2 space-y-1.5">
                  {[...idx.entries()].map(([endpoint, n]) => {
                    const r = allReceipts.find((x) => x.endpoint === endpoint) ?? null;
                    return (
                      <li key={endpoint} id={`receipt-${n}`} className="grid grid-cols-[1.8rem_1fr] gap-1 text-[12px] leading-snug">
                        <span className="font-bold text-stamp">[{n}]</span>
                        <span className="min-w-0">
                          <code className="break-all font-mono text-ink">{endpoint}</code>
                          {r && (
                            <span className="block text-ink-faint">
                              {r.source}, fetched {new Date(r.fetchedAt).toUTCString().replace(" GMT", " UTC")}
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                <p className="mt-3 text-[12px] leading-relaxed text-ink-faint">
                  Price going to zero is how a coin dies, not why. This certificate names the why, from data anyone can re-check with the calls above.
                </p>
              </>
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
              <DataByCoinGecko />
              {c.mode === "public" && <span className="text-ink-faint">Running on CoinGecko&apos;s public onchain API (GeckoTerminal)</span>}
            </div>
          </footer>
        </div>
      </div>
    </article>
  );
}

export function CertificateSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div className="sheet" aria-busy="true" aria-label="Writing the certificate">
      <div className="sheet-frame">
        <div className="sheet-body space-y-4 p-5">
          <div className="skeleton h-3 w-56" />
          <div className="skeleton h-9 w-72" />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
          <div className={`skeleton ${compact ? "h-24" : "h-32"}`} />
          <p className="font-mono text-[13px] text-ink-faint">Pulling the records from CoinGecko...</p>
        </div>
      </div>
    </div>
  );
}
