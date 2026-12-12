"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-4 pt-16 sm:px-6">
      <div className="sheet">
        <div className="sheet-frame">
          <div className="sheet-body p-6">
            <p className="label">Coroner</p>
            <h1 className="mt-2 font-display text-[32px] leading-tight">Something went wrong on this page.</h1>
            <p className="mt-3 text-[16px] leading-relaxed text-ink-soft">
              Nothing in any wallet was changed. This is usually Solana or CoinGecko being busy for a moment.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="btn btn-ink" onClick={() => retry()}>
                Try again
              </button>
              <Link href="/" className="btn btn-line">
                Back to the start
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
