// Coroner's mark is a toe tag: the label a coroner ties on. It doubles as favicon and loader.

export function TagMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <path d="M7 6.5c-3 1.2-4.6 3.6-4.2 6.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M10.5 4h17A1.5 1.5 0 0 1 29 5.5v21a1.5 1.5 0 0 1-1.5 1.5h-17L6 23.5v-15Z" fill="var(--color-manila)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      <circle cx="10.6" cy="16" r="2.1" fill="var(--color-paper)" stroke="currentColor" strokeWidth="1.4" />
      <path d="M16 11.5h8.5M16 16h8.5M16 20.5h5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <TagMark size={26} />
      <span className="font-display text-[23px] leading-none tracking-[-0.01em]">Coroner</span>
    </span>
  );
}
