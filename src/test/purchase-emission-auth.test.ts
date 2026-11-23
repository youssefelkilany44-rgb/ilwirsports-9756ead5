import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * RISK-E — purchase-emission claims must not let arbitrary callers probe,
 * claim, suppress, or trigger money analytics for orders they cannot see.
 *
 * The defect: claimPurchaseEmission (src/lib/commerce-events.functions.ts)
 * accepted an arbitrary order UUID over an unauthenticated server function
 * and ran it straight through the service_role-only claim_purchase_emission
 * RPC — no owner/guest proof. That made the RPC an oracle (existence +
 * paid-state via claimed/not_paid/already_emitted) and a cross-customer
 * claim/suppress primitive. It also failed OPEN on RPC error
 * (claimed:true), so a refused caller still emitted.
 *
 * Repair (this branch, no migration change):
 *   * order-visibility proof BEFORE the RPC: signed-in owner via the
 *     caller's own RLS-scoped client (orders.user_id = caller), or guest
 *     proof via guest_token (same secret as the receipt page). Anything
 *     else => { claimed:false, not_authorized } before the RPC runs.
 *   * fail CLOSED on RPC error/exception (claimed:false) — the client does
 *     not emit without a server claim (checkout.success claimPurchase).
 *   * the client forwards guest_token proof when present.
 *
 * These pin the code shape. The RPC's own paid-gate + least-privilege
 * grants are pinned by the migration's post-apply verification block and
 * the purchase_emission_claim tests; this suite pins the caller binding.
 */

const FN = "src/lib/commerce-events.functions.ts";
const PAGE = "src/routes/checkout.success.tsx";

function src(f: string): string {
  return readFileSync(join(process.cwd(), f), "utf8");
}

describe("RISK-E purchase emission cannot be driven by strangers", () => {
  it("the server function proves order visibility before the RPC", () => {
    const fn = src(FN);
    // Owner proof through the caller's own scoped client (never admin).
    expect(fn).toContain(".eq(\"user_id\", caller)");
    // Guest proof through the unguessable receipt token.
    expect(fn).toContain("guest_token");
    expect(fn).toContain('.is("user_id", null)');
    // The RPC call site comes after the visibility gate: the gate's
    // `if (!visible)` refusal precedes the service_role rpc invocation.
    // (indexOf finds the doc comment's RPC mention first, so anchor on the
    // actual invocation `supabaseAdmin.rpc`.)
    const gate = fn.indexOf("if (!visible)");
    const rpc = fn.indexOf("supabaseAdmin.rpc");
    expect(gate).toBeGreaterThan(-1);
    expect(rpc).toBeGreaterThan(gate);
  });

  it("refusal is fail-closed and reveals no paid-state", () => {
    const fn = src(FN);
    expect(fn).toContain('reason: "not_authorized"');
    expect(fn).toMatch(/return \{ claimed: false, reason: "not_authorized" \}/);
  });

  it("RPC errors fail closed (no fail-open emission)", () => {
    const fn = src(FN);
    expect(fn).not.toContain("claimed: true, reason: `rpc_error");
    expect(fn).not.toContain("claimed: true, reason: `rpc_exception");
    expect(fn).toContain("claimed: false, reason: `rpc_error");
    expect(fn).toContain("claimed: false, reason: `rpc_exception");
  });

  it("the input accepts guest proof (guest_token)", () => {
    const fn = src(FN);
    expect(fn).toContain("guest_token: z.string().uuid().optional()");
  });

  it("the checkout page forwards guest proof and honors refusal", () => {
    const page = src(PAGE);
    expect(page).toMatch(/guest_token: token/);
    // Refusal means do not emit: strict === true.
    expect(page).toContain("res?.claimed === true");
    expect(page).not.toContain("res?.claimed !== false");
    // A transport failure does NOT authorize a client-only Purchase event.
    const claimer = page.slice(page.indexOf("const claimPurchase: PurchaseClaimer"), page.indexOf("useEffect(() =>", page.indexOf("const claimPurchase: PurchaseClaimer")));
    expect(claimer).toMatch(/catch\s*\{[^}]*return false;/);
  });

  it("no anonymous path: every caller supplies owner identity or guest proof", () => {
    const fn = src(FN);
    // The handler reads the caller identity; there is no branch that
    // reaches the RPC with neither caller nor guest_token.
    expect(fn).toContain("const caller = (context as any)?.userId");
    expect(fn).toContain("if (!visible && data.guest_token)");
  });
});
