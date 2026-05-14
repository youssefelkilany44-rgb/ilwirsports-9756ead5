import { describe, it, expect } from "vitest";
import { isSuspicious, buildHashCounts } from "@/lib/payment-suspicious";

const HASH_A = "a".repeat(64);
const HASH_B = "b".repeat(64);

function row(overrides: Record<string, any> = {}): Record<string, any> {
  return {
    method: "upload",
    status: "pending",
    receipt_url: "https://x/r.png",
    amount_cents: 1000,
    receipt_hash: null,
    receipt_flags: null,
    ...overrides,
  };
}

describe("payment suspicious heuristic — duplicate receipt detection", () => {
  it("does not flag a unique receipt_hash", () => {
    const rows = [row({ receipt_hash: HASH_A }), row({ receipt_hash: HASH_B })];
    const counts = buildHashCounts(rows);
    expect(counts.get(HASH_A)).toBe(1);
    expect(isSuspicious(rows[0], 1000, counts)).toBe(false);
    expect(isSuspicious(rows[1], 1000, counts)).toBe(false);
  });

  it("flags every member of a duplicated hash group exactly once per row", () => {
    // Three submissions share HASH_A, one is HASH_B.
    const rows = [
      row({ id: "1", receipt_hash: HASH_A }),
      row({ id: "2", receipt_hash: HASH_A }),
      row({ id: "3", receipt_hash: HASH_A }),
      row({ id: "4", receipt_hash: HASH_B }),
    ];
    const counts = buildHashCounts(rows);
    expect(counts.get(HASH_A)).toBe(3);
    expect(counts.get(HASH_B)).toBe(1);

    const flagged = rows.filter((r) => isSuspicious(r, 1000, counts));
    // Exactly the 3 duplicate-hash rows are flagged — never the lone HASH_B.
    expect(flagged.map((r) => r.id)).toEqual(["1", "2", "3"]);
  });

  it("ignores null/undefined hashes when building counts", () => {
    const rows = [row({ receipt_hash: null }), row({ receipt_hash: undefined })];
    const counts = buildHashCounts(rows);
    expect(counts.size).toBe(0);
    expect(isSuspicious(rows[0], 1000, counts)).toBe(false);
  });

  it("still flags missing-receipt and amount-mismatch independently of hashCounts", () => {
    const counts = new Map<string, number>();
    expect(isSuspicious(row({ receipt_url: null }), 1000, counts)).toBe(true);
    expect(isSuspicious(row({ amount_cents: 999 }), 1000, counts)).toBe(true);
  });
});
