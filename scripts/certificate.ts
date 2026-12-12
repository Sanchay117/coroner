// Prints death certificates: pnpm tsx scripts/certificate.ts <mint> [<mint> ...]
// Or pass --from-wallet <address> [n] to certify the first n dead tokens of a wallet.
import "./env";
import { autopsy } from "../lib/autopsy";
import { certificateFor } from "../lib/certificate";
import { fmtDate, fmtUsd } from "../lib/classify";

async function main() {
  let mints = process.argv.slice(2);
  if (mints[0] === "--from-wallet") {
    const a = await autopsy(mints[1]);
    const n = Number(mints[2] ?? 4);
    mints = a.holdings.filter((h) => h.status === "dead" || h.status === "spam").slice(0, n).map((h) => h.mint);
  }
  for (const mint of mints) {
    const t0 = Date.now();
    const c = await certificateFor(mint);
    console.log(`\n=== ${c.name} (${c.symbol}) ${mint}  ${Date.now() - t0} ms`);
    console.log(`deceased=${c.deceased}  born ${fmtDate(c.born.at)} on ${c.born.where}  died ${fmtDate(c.died.at)}  lived ${c.livedDays} days`);
    console.log(`peak ${fmtUsd(c.peak?.priceUsd)} on ${fmtDate(c.peak?.at)}  down ${c.downFromPeakPct !== null ? Math.round(c.downFromPeakPct * 100) + "%" : "?"}  liq ${fmtUsd(c.liquidityUsd)}`);
    console.log(`CAUSE: ${c.cause.title}: ${c.cause.detail}`);
    for (const e of c.cause.evidence) console.log(`   evidence: ${e.text} ${e.link ?? ""} [${e.receipt?.endpoint.slice(0, 90)}]`);
    for (const e of c.complications) console.log(`   complication: ${e.text}`);
    console.log(`chart points ${c.chart.length}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
