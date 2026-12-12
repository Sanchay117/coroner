// Finds real wallets to examine: recent buyers of Solana's trending coins (CoinGecko onchain trades)
// that hold a handful to a few hundred token accounts and whose whole CoinGecko trade history can be
// read (up to 3,000 coins; longer histories are almost always bots). Writes one wallet per line, to
// feed scripts/measure.ts.
//
//   pnpm tsx scripts/find-samples.ts <out.txt> [pools=8] [candidates=150] [minAccounts=5] [maxAccounts=400]

import { writeFileSync } from "node:fs";
import { cgGet } from "../lib/cg";
import { rpc, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "../lib/solana";
import { TRADE_HISTORY_LIMIT } from "../lib/types";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no local settings
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface PoolsResponse {
  data: { attributes: { address: string; name: string } }[];
}
interface TradesResponse {
  data: { attributes: { tx_from_address: string; kind: string } }[];
}
interface PnlHead {
  data: { attributes: { total_tokens: number } };
}

async function countAccounts(owner: string): Promise<number | null> {
  let n = 0;
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const r = await rpc<{ value: unknown[] }>("getTokenAccountsByOwner", [
      owner,
      { programId },
      { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" },
    ]).catch(() => null);
    if (!r) return null;
    n += r.value.length;
    await sleep(300);
  }
  return n;
}

async function main() {
  const out = process.argv[2];
  if (!out) throw new Error("usage: find-samples.ts <out.txt> [pools] [candidates] [minAccounts] [maxAccounts]");
  const poolCount = Number(process.argv[3] ?? 8);
  const candidates = Number(process.argv[4] ?? 150);
  const minAccounts = Number(process.argv[5] ?? 5);
  const maxAccounts = Number(process.argv[6] ?? 400);

  const pools = await cgGet<PoolsResponse>("/onchain/networks/solana/trending_pools?duration=24h", { ttl: 600 });
  const picked = (pools?.data.data ?? []).slice(0, poolCount);
  const buyers = new Set<string>();
  for (const p of picked) {
    const t = await cgGet<TradesResponse>(`/onchain/networks/solana/pools/${p.attributes.address}/trades`, { ttl: 600 });
    for (const tr of t?.data.data ?? []) if (tr.attributes.kind === "buy") buyers.add(tr.attributes.tx_from_address);
    console.log(`${p.attributes.name}: ${buyers.size} buyers so far`);
  }

  const kept: string[] = [];
  let tooFew = 0;
  let tooMany = 0;
  let tooLong = 0;
  let noHistory = 0;
  let failed = 0;
  for (const owner of [...buyers].slice(0, candidates)) {
    const accounts = await countAccounts(owner);
    if (accounts === null) {
      failed++;
      continue;
    }
    if (accounts < minAccounts) {
      tooFew++;
      continue;
    }
    if (accounts > maxAccounts) {
      tooMany++;
      continue;
    }
    const head = await cgGet<PnlHead>(`/onchain/wallets/${owner}/pnl?networks=solana&per_page=1&page=1`, { ttl: 600, proOnly: true }).catch(() => null);
    const traded = head?.data.data.attributes.total_tokens;
    if (traded == null) {
      noHistory++;
      continue;
    }
    if (traded > TRADE_HISTORY_LIMIT) {
      tooLong++;
      continue;
    }
    kept.push(owner);
    console.log(`  keep ${owner}  ${accounts} accounts, ${traded} coins traded`);
  }

  writeFileSync(out, kept.join("\n") + "\n");
  console.log(
    `\nchecked ${Math.min(candidates, buyers.size)} buyers: kept ${kept.length}; fewer than ${minAccounts} accounts ${tooFew}, more than ${maxAccounts} ${tooMany}, history over ${TRADE_HISTORY_LIMIT} coins ${tooLong}, no CoinGecko history ${noHistory}, account count failed ${failed}`,
  );
  console.log(`pools: ${picked.map((p) => p.attributes.name).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
