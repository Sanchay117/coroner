const STEPS = [
  "Reading every token account in the wallet from Solana",
  "Asking CoinGecko when each coin last traded and how much liquidity it has left",
  "Sorting the living from the dead, and pricing what is left",
];

/** Shown the moment an examination is opened, while Solana and CoinGecko answer. */
export function ExaminationSkeleton() {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-10 pt-8 sm:px-6 sm:pt-12" aria-busy="true">
      <p className="label">Examination under way</p>
      <h1 className="mt-3 font-display text-[38px] leading-[1.05] sm:text-[54px]">Examining the wallet...</h1>
      <ol className="mt-6 max-w-[60ch] space-y-2.5">
        {STEPS.map((s, i) => (
          <li key={s} className="flex gap-3 text-[15.5px] leading-snug text-ink-soft">
            <span className="mt-1.5 inline-block h-2 w-2 shrink-0 animate-pulse rounded-full bg-stamp" style={{ animationDelay: `${i * 0.3}s` }} />
            {s}
          </li>
        ))}
      </ol>
      <p className="mt-4 font-mono text-[13px] text-ink-faint">Usually a few seconds. A wallet with hundreds of coins can take up to a minute the first time.</p>
      <ul className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className="tag tag-dim">
            <div className="skeleton h-4 w-24" />
            <div className="skeleton mt-2 h-3 w-40" />
            <div className="skeleton mt-3 h-3 w-48" />
          </li>
        ))}
      </ul>
    </div>
  );
}
