"use client";

import { useLinkStatus } from "next/link";

/**
 * Put inside a <Link>: a dot that pulses while the page it opens is on its way, so a tap never
 * looks ignored. It always takes its space, so nothing moves when it appears.
 */
export function LinkHint() {
  const { pending } = useLinkStatus();
  return <span aria-hidden="true" className={`link-hint ${pending ? "is-pending" : ""}`} />;
}
