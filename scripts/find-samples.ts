// Finds real wallets that hold many dead coins, to use as sample wallets on the site.
// Takes recent traders from trending Solana pools (CoinGecko onchain trades), counts their token
// accounts on Solana, then runs a full autopsy on the busiest ones.
// Usage: pnpm tsx scripts/find-samples.ts [pools=3] [autopsies=4]
import { autopsy } from "../lib/autopsy";
import { cgGet } from "../lib/cg";
import { rpc, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "../lib/solana";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface PoolsResponse {
  data: { attributes: { address: string; name: string } }[];
}
interface TradesResponse {
  data: { attributes: { tx_from_address: string; kind: string } }[];
}

async function countAccounts(owner: string): Promise<number> {
  let n = 0;
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    const r = await rpc<{ value: unknown[] }>("getTokenAccountsByOwner", [
      owner,
      { programId },
      { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" },
    ]).catch(() => null);
    n += r?.value.length ?? 0;
    await sleep(250);
  }
  return n;
}

async function main() {
  const poolCount = Number(process.argv[2] ?? 3);
  const autopsies = Number(process.argv[3] ?? 4);
  const pools = await cgGet<PoolsResponse>("/onchain/networks/solana/trending_pools?duration=24h", { ttl: 600 });
  const picked = (pools?.data.data ?? []).slice(0, poolCount);
  const traders = new Set<string>();
  for (const p of picked) {
    const t = await cgGet<TradesResponse>(`/onchain/networks/solana/pools/${p.attributes.address}/trades`, { ttl: 600 });
    for (const tr of t?.data.data ?? []) if (tr.attributes.kind === "buy") traders.add(tr.attributes.tx_from_address);
    console.log(`${p.attributes.name}: ${traders.size} buyers so far`);
  }

  const counted: { owner: string; accounts: number }[] = [];
  for (const owner of [...traders].slice(0, 60)) {
    const accounts = await countAccounts(owner);
    counted.push({ owner, accounts });
  }
  const busy = counted.filter((c) => c.accounts >= 40 && c.accounts <= 400).sort((a, b) => b.accounts - a.accounts);
  console.log(`\n${busy.length} buyers hold 40 to 400 token accounts`);
  for (const c of busy.slice(0, 12)) console.log(`  ${c.owner}  ${c.accounts} accounts`);

  console.log("\nAUTOPSIES:");
  for (const c of busy.slice(0, autopsies)) {
    try {
      const a = await autopsy(c.owner);
      const s = a.summary;
      console.log(
        `${c.owner}  tokens=${s.tokens} dead=${s.counts.dead} spam=${s.counts.spam} dying=${s.counts.dying} alive=${s.counts.alive} empty=${s.counts.empty} buryable=${s.buryableAccounts}`,
      );
    } catch (e) {
      console.log(`${c.owner}  autopsy failed: ${(e as Error).message}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
