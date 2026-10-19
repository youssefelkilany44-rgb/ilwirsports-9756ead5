// 021 T008 / FR-030 — shared confirm/audit protocol for store mutations.
// Contract-level, no DB: a preview writes 0 rows; the confirm key is a function of the
// diff hash; a retry with the same key yields no new audit; a stale preview is refused.
import { describe, expect, it } from "vitest";
import { mutationKey, planConfirm } from "@/lib/store/mutation-protocol.server";

const base = { tool: "store_update_product_draft", productId: "p1", diffHash: "h-1" };

describe("021 T008 store mutation protocol", () => {
  it("preview plans no write", () => {
    const plan = planConfirm({ ...base, confirm: false, currentDiffHash: "h-1" });
    expect(plan).toEqual({ mode: "preview", writes: 0, audit: 0 });
  });

  it("confirm with a matching diff writes once and audits once", () => {
    const plan = planConfirm({ ...base, confirm: true, currentDiffHash: "h-1", alreadyAudited: false });
    expect(plan).toEqual({ mode: "applied", writes: 1, audit: 1 });
  });

  it("a retry with the same key writes nothing and audits nothing new", () => {
    const plan = planConfirm({ ...base, confirm: true, currentDiffHash: "h-1", alreadyAudited: true });
    expect(plan).toEqual({ mode: "replayed", writes: 0, audit: 0 });
  });

  it("a confirm after the product changed is refused as stale", () => {
    const plan = planConfirm({ ...base, confirm: true, currentDiffHash: "h-2", alreadyAudited: false });
    expect(plan).toEqual({ mode: "stale", writes: 0, audit: 0, error: "stale_preview" });
  });

  it("the idempotency key is stable for the same tool, product and diff", () => {
    expect(mutationKey("t", "p", "h")).toBe(mutationKey("t", "p", "h"));
    expect(mutationKey("t", "p", "h")).not.toBe(mutationKey("t", "p", "h2"));
    expect(mutationKey("t", "p", "h")).not.toBe(mutationKey("t2", "p", "h"));
  });
});
