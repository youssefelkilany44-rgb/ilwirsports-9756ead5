/**
 * 021 FR-030 — pure confirm/audit decision for every store mutation.
 * The side effects (the write, the single audit row) are performed by the caller
 * inside one transaction; this module decides which one, and it is the only place
 * the rule lives.
 */
import { createHash } from "node:crypto";

export interface ConfirmInput {
  tool: string;
  productId: string;
  /** Hash of the diff the operator previewed. */
  diffHash: string;
  /** Hash of the diff recomputed from the product at confirm time. */
  currentDiffHash: string;
  confirm: boolean;
  /** True when an audit row with this idempotency key already exists.
   *  Optional: a preview never reads it, and an omitted value means "not yet audited". */
  alreadyAudited?: boolean;
}

export type ConfirmPlan =
  | { mode: "preview"; writes: 0; audit: 0 }
  | { mode: "applied"; writes: 1; audit: 1 }
  | { mode: "replayed"; writes: 0; audit: 0 }
  | { mode: "stale"; writes: 0; audit: 0; error: "stale_preview" };

export function mutationKey(tool: string, productId: string, diffHash: string): string {
  return createHash("sha256").update(`${tool}|${productId}|${diffHash}`).digest("hex");
}

export function planConfirm(input: ConfirmInput): ConfirmPlan {
  if (!input.confirm) return { mode: "preview", writes: 0, audit: 0 };
  if (input.currentDiffHash !== input.diffHash) {
    return { mode: "stale", writes: 0, audit: 0, error: "stale_preview" };
  }
  if (input.alreadyAudited) return { mode: "replayed", writes: 0, audit: 0 };
  return { mode: "applied", writes: 1, audit: 1 };
}
