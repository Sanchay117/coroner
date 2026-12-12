import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 pt-16 sm:px-6">
      <div className="sheet">
        <div className="sheet-frame">
          <div className="sheet-body p-6">
            <p className="label">Coroner</p>
            <h1 className="mt-2 font-display text-[32px] leading-tight">No record at this address.</h1>
            <p className="mt-3 text-[16px] leading-relaxed text-ink-soft">The page you asked for isn&apos;t in the register.</p>
            <div className="mt-6">
              <Link href="/" className="btn btn-ink">
                Examine a wallet
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
