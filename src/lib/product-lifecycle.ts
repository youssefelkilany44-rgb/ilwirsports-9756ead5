/**
 * Spec 014 T-014-053 — product lifecycle safety, as pure decisions.
 *
 * The server functions in admin.functions.ts call these so the refusals are
 * unit-testable without a live database. A product with orders may never be
 * hard-deleted; changing kind on an ordered product is blocked; duplicate
 * never reuses the slug.
 */

export type LifecycleDecision =
  | { ok: true }
  | { ok: false; code: string; message: string };

export function refuseHardDeleteIfOrdered(orderLineCount: number): LifecycleDecision {
  if (orderLineCount > 0) {
    return {
      ok: false,
      code: "has_orders",
      message: `This product has ${orderLineCount} order line${orderLineCount === 1 ? "" : "s"}. Archive it instead of deleting.`,
    };
  }
  return { ok: true };
}

export function refuseKindChangeIfOrdered(args: {
  beforeKind: string | null | undefined;
  nextKind: string | null | undefined;
  orderLineCount: number;
}): LifecycleDecision {
  const before = args.beforeKind ?? "";
  const next = args.nextKind ?? before;
  if (!next || next === before) return { ok: true };
  if (args.orderLineCount > 0) {
    return {
      ok: false,
      code: "kind_locked",
      message: `Cannot change kind from "${before}" to "${next}" — this product has orders. Kind is part of the paid contract.`,
    };
  }
  return { ok: true };
}

/** Duplicate never copies the slug. Collision-avoidance is the caller's job. */
export function slugForDuplicate(sourceSlug: string, taken: ReadonlySet<string>): string {
  const base = (sourceSlug || "product").replace(/-copy(-\d+)?$/, "");
  let candidate = `${base}-copy`;
  let n = 2;
  while (taken.has(candidate)) {
    candidate = `${base}-copy-${n}`;
    n += 1;
  }
  return candidate;
}

export function archivePatch(nowIso: string) {
  return {
    is_active: false,
    status: "archived" as const,
    archived_at: nowIso,
    catalog_visible: false,
  };
}

export function restorePatch() {
  return {
    is_active: false,
    status: "draft" as const,
    archived_at: null,
    // Restore is not publish. Catalog stays off until an explicit publish.
    catalog_visible: false,
  };
}
