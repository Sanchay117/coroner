import { Keypair, Transaction } from "@solana/web3.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BuryItem } from "../lib/bury";

vi.mock("../lib/rpc-client", () => ({
  freshAccounts: vi.fn(),
  latestBlockhash: vi.fn(),
  simulate: vi.fn(),
}));

import { checkBurial, testBurial } from "../lib/burial-check";
import { freshAccounts, latestBlockhash, simulate } from "../lib/rpc-client";

const owner = Keypair.generate().publicKey;
const blockhash = "GHtXQBsoZHVnNFa9YevAzFr17DJjgHXk3ycTKD5xD3Zi";
/** What a token account opened after Solana's December rent cut holds. */
const FRESH_DEPOSIT = 754_475;

const ok = { err: null, logs: [], unitsConsumed: 30_000 };
const refused = { err: { InstructionError: [2, { Custom: 17 }] }, logs: ["Program TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA failed: custom program error: 0x11"] };

function items(n: number): BuryItem[] {
  return Array.from({ length: n }, (_, i) => ({
    account: Keypair.generate().publicKey.toBase58(),
    mint: Keypair.generate().publicKey.toBase58(),
    program: "token" as const,
    amountRaw: "1000",
    decimals: 6,
    lamports: 2_039_280, // the examination's figure; the check must use the fresh one
    label: `T${i}`,
  }));
}

/** What Solana says the accounts hold now: every one unchanged unless `change` says otherwise (null = closed). */
function onChain(list: BuryItem[], change: Record<string, { frozen: boolean } | null> = {}) {
  const m = new Map<string, { amountRaw: string; lamports: number; frozen: boolean }>();
  for (const it of list) {
    const c = change[it.account];
    if (c === null) continue;
    m.set(it.account, { amountRaw: it.amountRaw, lamports: FRESH_DEPOSIT, frozen: c?.frozen ?? false });
  }
  vi.mocked(freshAccounts).mockResolvedValue(m);
}

/** Token accounts a simulated transaction touches. */
function accountsIn(b64: string): string[] {
  return Transaction.from(Buffer.from(b64, "base64")).instructions.flatMap((ix) => ix.keys.map((k) => k.pubkey.toBase58()));
}

beforeEach(() => {
  vi.mocked(freshAccounts).mockReset();
  vi.mocked(simulate).mockReset();
  vi.mocked(latestBlockhash).mockResolvedValue({ blockhash, lastValidBlockHeight: 1_000 });
});

describe("checkBurial", () => {
  it("runs every transaction on Solana and keeps every account when all pass", async () => {
    const list = items(30);
    onChain(list);
    vi.mocked(simulate).mockResolvedValue(ok);
    const check = await checkBurial(owner, list);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.burials.length).toBeGreaterThan(1);
    expect(simulate).toHaveBeenCalledTimes(check.burials.length);
    expect(check.burials.flatMap((b) => b.items.map((x) => x.account)).sort()).toEqual(list.map((x) => x.account).sort());
    expect(check.skipped).toEqual([]);
  });

  it("leaves out a coin Solana refuses on its own, then runs the rest again", async () => {
    const list = items(12);
    const bad = list[3].account;
    onChain(list);
    vi.mocked(simulate).mockImplementation(async (b64) => (accountsIn(b64).includes(bad) ? refused : ok));
    const check = await checkBurial(owner, list);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    const kept = check.burials.flatMap((b) => b.items.map((x) => x.account));
    expect(kept).not.toContain(bad);
    expect(kept).toHaveLength(11);
    expect(check.skipped).toEqual([{ account: bad, reason: expect.stringContaining("Solana refused it in a test run"), refused: true }]);
    // The repacked transactions were run again before being offered for signing.
    const lastCalls = vi.mocked(simulate).mock.calls.slice(-check.burials.length).map(([b64]) => accountsIn(b64));
    expect(lastCalls.flat()).not.toContain(bad);
  });

  it("skips accounts closed or frozen since the examination, without calling them refused", async () => {
    const list = items(5);
    onChain(list, { [list[0].account]: null, [list[1].account]: { frozen: true } });
    vi.mocked(simulate).mockResolvedValue(ok);
    const check = await checkBurial(owner, list);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.skipped).toEqual([
      { account: list[0].account, reason: "Already closed." },
      { account: list[1].account, reason: "Frozen by its creator." },
    ]);
    expect(check.burials.flatMap((b) => b.items)).toHaveLength(3);
  });

  it("throws when the wallet can't pay the network fee", async () => {
    const list = items(3);
    onChain(list);
    vi.mocked(simulate).mockResolvedValue({ err: "InsufficientFundsForFee", logs: [] });
    await expect(checkBurial(owner, list)).rejects.toThrow("InsufficientFundsForFee");
  });

  it("says so when Solana refuses every coin", async () => {
    const list = items(3);
    onChain(list);
    vi.mocked(simulate).mockResolvedValue(refused);
    const check = await checkBurial(owner, list);
    expect(check).toMatchObject({ ok: false, message: expect.stringContaining("refused every one") });
  });

  it("stops before signing when a transaction fails but no single coin does", async () => {
    const list = items(3);
    onChain(list);
    vi.mocked(simulate).mockResolvedValueOnce(refused).mockResolvedValue(ok);
    await expect(checkBurial(owner, list)).rejects.toThrow("A check before signing failed");
  });
});

describe("testBurial", () => {
  it("reports what the burial would do, using the deposits Solana holds now", async () => {
    const list = items(30);
    onChain(list, { [list[0].account]: null });
    vi.mocked(simulate).mockResolvedValue(ok);
    const r = await testBurial(owner, list);
    expect(r.accounts).toBe(29);
    expect(r.lamports).toBe(29 * FRESH_DEPOSIT);
    expect(r.txs).toBeGreaterThan(1);
    expect(r.refused).toEqual([]);
    expect(r.gone).toHaveLength(1);
    expect(Date.parse(r.ranAt)).not.toBeNaN();
  });

  it("turns a burial that can't happen into an error", async () => {
    const list = items(2);
    onChain(list, { [list[0].account]: null, [list[1].account]: null });
    await expect(testBurial(owner, list)).rejects.toThrow("None of these accounts can be buried any more");
  });
});
