import { Keypair, PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { describe, expect, it } from "vitest";
import { MEMO_PROGRAM, REGISTRY, memoText, netReturnLamports, packBurials, type BuryItem } from "../lib/bury";

const owner = Keypair.generate().publicKey;
const blockhash = "GHtXQBsoZHVnNFa9YevAzFr17DJjgHXk3ycTKD5xD3Zi";

function item(i: number, amountRaw = "1000", program: BuryItem["program"] = "token"): BuryItem {
  return {
    account: Keypair.generate().publicKey.toBase58(),
    mint: Keypair.generate().publicKey.toBase58(),
    program,
    amountRaw,
    decimals: 6,
    lamports: 2_039_280,
    label: `T${i}`,
  };
}

describe("packBurials", () => {
  it("keeps every transaction under 1,232 bytes and loses no account", () => {
    const items = Array.from({ length: 40 }, (_, i) => item(i));
    const burials = packBurials(owner, items, blockhash);
    expect(burials.length).toBeGreaterThan(1);
    for (const b of burials) {
      const bytes = b.tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length;
      expect(bytes).toBeLessThanOrEqual(1232);
    }
    const packed = burials.flatMap((b) => b.items.map((x) => x.account));
    expect(packed).toEqual(items.map((x) => x.account));
  });

  it("burns the exact balance, closes to the owner, and only the owner signs", () => {
    const it0 = item(0, "123456789");
    const [b] = packBurials(owner, [it0], blockhash);
    const ixs = b.tx.instructions;
    const token = ixs.filter((ix) => ix.programId.equals(TOKEN_PROGRAM_ID));
    expect(token).toHaveLength(2);
    const [burn, close] = token;
    // burnChecked: tag 15, u64 amount, u8 decimals
    expect(burn.data[0]).toBe(15);
    expect(burn.data.readBigUInt64LE(1)).toBe(BigInt("123456789"));
    expect(burn.data[9]).toBe(6);
    expect(burn.keys[0].pubkey.toBase58()).toBe(it0.account);
    // closeAccount: tag 9; destination and authority are the owner
    expect(close.data[0]).toBe(9);
    expect(close.keys[0].pubkey.toBase58()).toBe(it0.account);
    expect(close.keys[1].pubkey.equals(owner)).toBe(true);
    expect(close.keys[2].pubkey.equals(owner)).toBe(true);
    // the registry marker rides along read-only and unsigned
    const reg = close.keys.find((k) => k.pubkey.toBase58() === REGISTRY)!;
    expect(reg.isSigner).toBe(false);
    expect(reg.isWritable).toBe(false);
    // nothing but the owner is asked to sign
    const signers = b.tx.compileMessage().accountKeys.slice(0, b.tx.compileMessage().header.numRequiredSignatures);
    expect(signers.map((k) => k.toBase58())).toEqual([owner.toBase58()]);
  });

  it("only closes empty accounts, without a burn", () => {
    const [b] = packBurials(owner, [item(0, "0")], blockhash);
    const token = b.tx.instructions.filter((ix) => ix.programId.equals(TOKEN_PROGRAM_ID));
    expect(token).toHaveLength(1);
    expect(token[0].data[0]).toBe(9);
  });

  it("uses the Token-2022 program for Token-2022 accounts", () => {
    const [b] = packBurials(owner, [item(0, "5", "token-2022")], blockhash);
    expect(b.tx.instructions.filter((ix) => ix.programId.equals(TOKEN_2022_PROGRAM_ID))).toHaveLength(2);
  });

  it("writes a memo with the real count", () => {
    const burials = packBurials(owner, [item(0), item(1), item(2)], blockhash);
    const memoIx = burials[0].tx.instructions.find((ix) => ix.programId.equals(new PublicKey(MEMO_PROGRAM)))!;
    expect(Buffer.from(memoIx.data).toString("utf8")).toBe(memoText(3));
  });

  it("returns more SOL than the fees cost", () => {
    const burials = packBurials(owner, Array.from({ length: 12 }, (_, i) => item(i)), blockhash);
    expect(netReturnLamports(burials)).toBeGreaterThan(12 * 2_039_280 * 0.95);
  });
});
