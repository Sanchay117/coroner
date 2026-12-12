// Proves burials work on mainnet without anyone's signature: builds the exact transactions the site
// would ask a wallet to sign, then asks Solana to simulate each one (signature checks off).
//
//   pnpm tsx scripts/simulate-burial.ts <wallet> [maxItems]

import "./env";
import { PublicKey } from "@solana/web3.js";
import { autopsy } from "../lib/autopsy";
import { netReturnLamports, packBurials, type BuryItem } from "../lib/bury";
import { cleanName, fmtSol, tradedRecently } from "../lib/classify";
import { rpc } from "../lib/solana";

interface Sim {
  value: { err: unknown; logs: string[] | null; unitsConsumed?: number };
}

async function main() {
  const wallet = process.argv[2];
  const max = Number(process.argv[3] ?? 1000);
  if (!wallet) throw new Error("usage: simulate-burial.ts <wallet> [maxItems]");

  const t0 = Date.now();
  const a = await autopsy(wallet);
  // The same accounts the site ticks by default: every buryable one but coins that traded this week.
  const items: BuryItem[] = a.holdings
    .filter((h) => h.buryable && !tradedRecently(h, a.examinedAt))
    .slice(0, max)
    .map((h) => ({
      account: h.account,
      mint: h.mint,
      program: h.program,
      amountRaw: h.amountRaw,
      decimals: h.decimals,
      lamports: h.lamports,
      label: cleanName(h.market?.symbol) || h.mint.slice(0, 4),
    }));
  console.log(`examined in ${((Date.now() - t0) / 1000).toFixed(1)}s: ${items.length} buryable accounts`);

  const { value } = await rpc<{ value: { blockhash: string } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const burials = packBurials(new PublicKey(wallet), items, value.blockhash);
  console.log(`${burials.length} transactions, net return ${fmtSol(netReturnLamports(burials))} SOL`);

  let ok = 0;
  let units = 0;
  for (const [i, b] of burials.entries()) {
    const raw = b.tx.serialize({ requireAllSignatures: false, verifySignatures: false });
    const sim = await rpc<Sim>("simulateTransaction", [
      raw.toString("base64"),
      { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" },
    ]);
    const v = sim.value;
    const tag = `tx ${i + 1}/${burials.length} (${b.items.length} accounts, ${raw.length} bytes)`;
    if (v.err) {
      console.log(`FAIL ${tag}: ${JSON.stringify(v.err)}`);
      for (const l of (v.logs ?? []).filter((l) => /error|failed|invalid|insufficient/i.test(l)).slice(0, 6)) console.log(`    ${l}`);
    } else {
      ok++;
      units += v.unitsConsumed ?? 0;
      console.log(`ok   ${tag}: ${v.unitsConsumed} compute units`);
    }
  }
  console.log(`\n${ok} of ${burials.length} transactions would succeed; ${units} compute units used in the successful ones`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
