// The death certificate. Part I and Part II follow the WHO international form of medical
// certificate of cause of death; every fact carries a numbered receipt for the call behind it.

import type { Certificate, Evidence } from "@/lib/certificate";
import { fmtDate, fmtPrice, fmtUsd } from "@/lib/classify";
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
}

const PART_I = ["(a)", "(b)", "(c)", "(d)"];

function receiptIndex(c: Certificate): Map<string, number> {
  const idx = new Map<string, number>();
  const add = (r?: Receipt) => {
    if (r && !idx.has(r.endpoint)) idx.set(r.endpoint, idx.size + 1);
  };
  const ev = (e: Evidence | null | undefined) => add(e?.receipt);
  ev(c.born.evidence);
  ev(c.died.evidence);
  ev(c.peak?.evidence);
  c.chain.forEach((l) => l.evidence.forEach(ev));
  c.complications.forEach(ev);
  c.cause.evidence.forEach(ev);
  c.receipts.forEach(add);
  return idx;
}

function Ref({ e, idx }: { e?: Evidence | null; idx: Map<string, number> }) {
  if (!e?.receipt) return null;
  const n = idx.get(e.receipt.endpoint);
  return (
    <a href={`#receipt-${n}`} className="ml-0.5 align-super font-sans text-[10px] font-bold text-stamp no-underline" title={e.text}>
      [{n}]
    </a>
  );
}

function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`row px-4 py-3 sm:px-5 ${className}`}>
      <p className="label">{label}</p>
      <div className="typed mt-1 text-[15.5px] leading-snug">{children}</div>
    </div>
  );
}

export function certificateNumber(mint: string): string {
  return `CR-${mint.slice(0, 4).toUpperCase()}-${mint.slice(-4).toUpperCase()}`;
}

export function CertificateView({ cert, holder, compact = false }: { cert: Certificate; holder?: HolderLine | null; compact?: boolean }) {
  const idx = receiptIndex(cert);
  const c = cert;
  return (
    <article className="sheet settle" aria-label={`Death certificate for ${c.name}`}>
      <div className="sheet-frame">
        <div className="sheet-body">
          {/* Heading */}
          <header className="row px-4 pb-4 pt-5 sm:px-5">
            <p className="label">Cause of death, as found by Coroner from CoinGecko data</p>
            <h2 className="mt-1.5 font-display text-[30px] leading-none tracking-[0.02em] sm:text-[36px]">Certificate of Death</h2>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="whitespace-nowrap font-mono text-[12px] leading-relaxed text-ink-soft sm:text-[12.5px]">
                <div>No. {certificateNumber(c.mint)}</div>
                <div>Issued {fmtDate(c.issuedAt)}</div>
              </div>
              <span
                className={`stamp stamp-slam ml-auto mr-1 shrink-0 -rotate-[7deg] text-[17px] sm:text-[23px] ${c.deceased ? "" : "text-alive"}`}
                style={{ animationDelay: "0.55s" }}
              >
                {c.deceased ? "Deceased" : "Alive"}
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
                  </>
                )}{" "}
                · can sell for {fmtUsd(holder.sellableUsd)}
              </p>
            </div>
          )}

          {/* Particulars */}
          <div className="grid sm:grid-cols-2">
            <Field label="Name of deceased" className="sm:border-r sm:border-rule">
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
                  <Ref e={c.born.evidence} idx={idx} />
                </>
              ) : (
                "Not on record"
              )}
            </Field>
            <Field label={c.deceased ? "Date of death (last trade)" : "Last trade"}>
              {c.deceased ? fmtDate(c.died.at) : "Still trading"}
              <Ref e={c.died.evidence} idx={idx} />
            </Field>
            {!compact && (
              <>
                <Field label="Age at death" className="sm:border-r sm:border-rule">
                  {c.livedDays !== null ? `${c.livedDays} day${c.livedDays === 1 ? "" : "s"}` : "unknown"}
                </Field>
                <Field label="Highest price">
                  {c.peak ? (
                    <>
                      {fmtPrice(c.peak.priceUsd)} on {fmtDate(c.peak.at)}
                      <Ref e={c.peak.evidence} idx={idx} />
                      {c.downFromPeakPct !== null && <span className="text-ink-soft"> · down {Math.round(c.downFromPeakPct * 100)}%</span>}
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
              <p className="font-mono text-[11.5px] text-ink-faint">liquidity left {fmtUsd(c.liquidityUsd)}</p>
            </div>
            <Pulse chart={c.chart} bornAt={c.born.at} diedAt={c.died.at} endAt={c.issuedAt} deceased={c.deceased} busiest={c.busiestDay} height={compact ? 110 : 132} compact={compact} />
          </section>

          {/* Cause of death */}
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
                        {l.evidence.map((e, j) =>
                          e.link ? (
                            <a key={j} href={e.link} target="_blank" rel="noreferrer" className="link ml-1 font-sans text-[12px] text-stamp">
                              view transaction
                            </a>
                          ) : (
                            <Ref key={j} e={e} idx={idx} />
                          ),
                        )}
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
                            <Ref e={e} idx={idx} />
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

          {/* Underlying cause: the one line people take away */}
          <section className="row bg-paper/70 px-4 py-4 sm:px-5">
            <p className="label">{c.deceased ? "Underlying cause" : "Finding"}</p>
            <p className="mt-1 font-display text-[26px] leading-tight sm:text-[30px]">{c.cause.title}</p>
            {!compact && <p className="mt-1.5 max-w-[60ch] text-[14.5px] leading-relaxed text-ink-soft">{c.cause.detail}</p>}
          </section>

          {/* Receipts */}
          <footer className="px-4 py-4 sm:px-5">
            {!compact && (
              <>
                <p className="label">Receipts</p>
                <ol className="mt-2 space-y-1.5">
                  {[...idx.entries()].map(([endpoint, n]) => {
                    const r = c.receipts.find((x) => x.endpoint === endpoint) ?? null;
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
