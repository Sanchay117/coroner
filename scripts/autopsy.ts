// Runs an autopsy from the command line: pnpm tsx scripts/autopsy.ts <wallet> [--json]
import "./env";
import { autopsy } from "../lib/autopsy";
import { fmtSol, fmtUsd } from "../lib/classify";

async function main() {
  const wallet = process.argv[2];
  if (!wallet) {
    console.error("usage: tsx scripts/autopsy.ts <wallet> [--json]");
    process.exit(1);
  }
  const t0 = Date.now();
  const a = await autopsy(wallet);
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(a, null, 2));
    return;
  }
  const s = a.summary;
  console.log(`wallet ${a.wallet}  mode=${a.mode}  ${Date.now() - t0} ms`);
  console.log("counts", s.counts);
  console.log(
    `realized ${fmtUsd(s.realizedUsd, { signed: true })}  costHeld ${fmtUsd(s.costHeldUsd)}  costDead ${fmtUsd(s.costDeadUsd)}  valueHeld ${fmtUsd(s.valueHeldUsd)}  real ${fmtUsd(s.realResultUsd, { signed: true })}`,
  );
  console.log(`buryable ${s.buryableAccounts} accounts, reclaim ${fmtSol(s.reclaimableLamports)} SOL`);
  for (const h of a.holdings.slice(0, 40)) {
    const name = (h.market?.symbol ?? h.mint.slice(0, 6)).padEnd(12).slice(0, 12);
    console.log(
      `${h.status.padEnd(6)} ${name} val=${fmtUsd(h.valueUsd).padEnd(10)} cost=${fmtUsd(h.costHeldUsd).padEnd(10)} liq=${fmtUsd(h.market?.liquidityUsd).padEnd(10)} ${h.reason}${h.closeBlocker ? "  [blocked: " + h.closeBlocker + "]" : ""}`,
    );
  }
  console.log("notes", a.notes);
  console.log("receipts", a.receipts);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
