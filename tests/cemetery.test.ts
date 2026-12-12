import { describe, expect, it } from "vitest";
import { emptiedLamports } from "../lib/solana";

// The Cemetery reads each burial's returned deposits from the transaction itself, because accounts
// opened before and after Solana's rent cuts hold different deposits.

describe("emptiedLamports", () => {
  it("adds up the deposits of the accounts a burial closed, not the fee payer's balance", () => {
    const tx = {
      meta: {
        err: null,
        // fee payer, an old account (pre-September 2026 deposit), a new one (after 9 Dec 2026), the marker
        preBalances: [5_000_000, 2_039_280, 754_475, 1],
        postBalances: [7_781_255, 0, 0, 1],
      },
    };
    expect(emptiedLamports(tx)).toBe(2_793_755);
  });

  it("is null for a missing or failed transaction", () => {
    expect(emptiedLamports(null)).toBeNull();
    expect(emptiedLamports({ meta: { err: { InstructionError: [0, "Custom"] }, preBalances: [1, 2], postBalances: [1, 0] } })).toBeNull();
  });
});
