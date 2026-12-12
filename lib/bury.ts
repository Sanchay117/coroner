// Builds the burial transactions (browser side). For each dead token account: burn whatever is
// left, then close the account so its rent comes back to the owner. Coroner never holds funds and
// never asks for any other permission: the owner signs every transaction.

import { createBurnCheckedInstruction, createCloseAccountInstruction, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { ComputeBudgetProgram, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";

/**
 * A read-only marker added to every burial. It owns nothing and signs nothing; it only lets anyone
 * list Coroner burials from Solana itself (getSignaturesForAddress), the way Solana Pay references work.
 */
export const REGISTRY = "CoronerCemetery1111111111111111111111111111";
export const MEMO_PROGRAM = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export interface BuryItem {
  account: string;
  mint: string;
  program: "token" | "token-2022";
  amountRaw: string;
  decimals: number;
  lamports: number;
  label: string;
}

const MAX_TX_BYTES = 1232;
/** Compute units per account: burn plus close, with room to spare. */
const CU_PER_ITEM = 12_000;
const CU_BASE = 10_000;
/** A small priority fee so burials land when the network is busy (about 0.00001 SOL per transaction). */
const MICRO_LAMPORTS_PER_CU = 50_000;

export function itemInstructions(owner: PublicKey, item: BuryItem, withRegistry: boolean): TransactionInstruction[] {
  const programId = item.program === "token-2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
  const account = new PublicKey(item.account);
  const out: TransactionInstruction[] = [];
  const amount = BigInt(item.amountRaw);
  if (amount > BigInt(0)) {
    out.push(createBurnCheckedInstruction(account, new PublicKey(item.mint), owner, amount, item.decimals, [], programId));
  }
  const close = createCloseAccountInstruction(account, owner, owner, [], programId);
  if (withRegistry) close.keys.push({ pubkey: new PublicKey(REGISTRY), isSigner: false, isWritable: false });
  out.push(close);
  return out;
}

function memo(owner: PublicKey, text: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(MEMO_PROGRAM),
    keys: [{ pubkey: owner, isSigner: true, isWritable: false }],
    data: new TextEncoder().encode(text) as unknown as Buffer,
  });
}

export function memoText(n: number): string {
  return `Coroner buried ${n} dead token account${n === 1 ? "" : "s"}`;
}

function assemble(owner: PublicKey, items: BuryItem[], blockhash: string, memoCount: number): Transaction {
  const tx = new Transaction({ feePayer: owner, recentBlockhash: blockhash });
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: CU_BASE + CU_PER_ITEM * Math.max(items.length, 1) }));
  tx.add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: MICRO_LAMPORTS_PER_CU }));
  items.forEach((it, i) => tx.add(...itemInstructions(owner, it, i === 0)));
  tx.add(memo(owner, memoText(memoCount)));
  return tx;
}

/** Wire size: signature count byte, one 64-byte signature per signer, then the message. */
function size(tx: Transaction): number {
  const message = tx.compileMessage();
  return 1 + 64 * message.header.numRequiredSignatures + message.serialize().length;
}

export interface Burial {
  tx: Transaction;
  items: BuryItem[];
}

/** Packs burials into as few transactions as fit under Solana's 1,232-byte limit. */
export function packBurials(owner: PublicKey, items: BuryItem[], blockhash: string): Burial[] {
  const out: Burial[] = [];
  let current: BuryItem[] = [];
  for (const item of items) {
    const trial = [...current, item];
    // Size with a two-digit count in the memo, the longest it can be.
    if (current.length > 0 && size(assemble(owner, trial, blockhash, 99)) > MAX_TX_BYTES) {
      out.push({ tx: assemble(owner, current, blockhash, current.length), items: current });
      current = [item];
    } else {
      current = trial;
    }
  }
  if (current.length) out.push({ tx: assemble(owner, current, blockhash, current.length), items: current });
  return out;
}

/** Rent that comes back, minus what the transactions cost (base fee plus priority fee). */
export function netReturnLamports(burials: Burial[]): number {
  let back = 0;
  let fees = 0;
  for (const b of burials) {
    back += b.items.reduce((s, it) => s + it.lamports, 0);
    const cu = CU_BASE + CU_PER_ITEM * b.items.length;
    fees += 5000 + Math.ceil((cu * MICRO_LAMPORTS_PER_CU) / 1_000_000);
  }
  return back - fees;
}
