import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { readMcpRegistryEvidence } from "./support/mcp-registry-boundary";
import {
  isProtectedStoreTable,
  STORE_CATALOG_GUARD_MESSAGE,
} from "@/lib/mcp/tools/_store-catalog-guard";

describe("MCP Boundary Audit — Spec 006 S-M01…S-M05", () => {
  // Spec 019 T103 removed the legacy publish_product_with_confirmation bypass; the single
  // publish path is store_publish_product_with_confirmation (preview then confirm token).
  const publishSrc = readFileSync(
    "src/lib/mcp/tools/store-publish-product-with-confirmation.ts",
    "utf8",
  );
  const attachSrc = readFileSync(
    "src/lib/mcp/tools/attach-product-media-with-confirmation.ts",
    "utf8",
  );
  const adminInsertSrc = readFileSync("src/lib/mcp/tools/admin-insert.ts", "utf8");
  const adminUpdateSrc = readFileSync("src/lib/mcp/tools/admin-update.ts", "utf8");
  const adminDeleteSrc = readFileSync("src/lib/mcp/tools/admin-delete.ts", "utf8");

  // ---------------- S-M01: Inventory & Reachability ----------------
  it("S-M01: every exported tool is registered exactly once with strict helper isolation", () => {
    const evidence = readMcpRegistryEvidence();
    expect(evidence.moduleCount).toBeGreaterThanOrEqual(150);
    expect(evidence.issues).toEqual([]);
    expect([...evidence.registryNames].sort()).toEqual([...evidence.names].sort());
    expect([...evidence.manifestNames].sort()).toEqual([...evidence.registryNames].sort());
  });

  // ---------------- S-M02 & S-M02a: Read-Only Tools Invariant & RPC Guard ----------------
  // Each entry must be provably non-mutating: Postgres STABLE (or IMMUTABLE) functions
  // cannot modify the database, so volatility is the evidence, not the name.
  //   get_my_profile_sensitive_fields  - STABLE SECURITY DEFINER
  //   get_active_membership_tier       - STABLE SECURITY DEFINER (20260614203132)
  const ALLOWED_READ_RPCS = new Set([
    "get_my_profile_sensitive_fields",
    "get_active_membership_tier",
    "admin_list_public_schema_metadata",
    "get_my_reward_points_balance",
    "commerce_my_free_reward_receipt_v1",
    "get_session_occupancy",
  ]);

  function verifyReadOnlyTool(src: string): { ok: boolean; violations: string[] } {
    const violations: string[] = [];
    if (src.includes(".insert(")) violations.push(".insert() detected");
    if (src.includes(".update(")) violations.push(".update() detected");
    if (src.includes(".delete(")) violations.push(".delete() detected");
    if (src.includes(".upsert(")) violations.push(".upsert() detected");

    // S-M02a: Check RPC calls against allowlist of known getter RPCs
    const rpcMatches = src.matchAll(/\.rpc\(\s*["']([^"']+)["']/g);
    for (const match of rpcMatches) {
      const rpcName = match[1];
      if (!ALLOWED_READ_RPCS.has(rpcName)) {
        violations.push(`disallowed RPC call: ${rpcName}`);
      }
    }

    return {
      ok: violations.length === 0,
      violations,
    };
  }

  it("S-M02 & S-M02a: read tools contain no table mutations and only call allowlisted getter RPCs", () => {
    const readTools = [
      "admin-store-overview.ts",
      "admin-list-products.ts",
      "admin-get-product-detail.ts",
      "admin-diagnose-product.ts",
      "admin-get-channel-feed-status.ts",
      "admin-get-recent-store-errors.ts",
      "feed-preview-diff.ts",
      "validate-product-jsonld.ts",
      "admin-select.ts",
      "admin-list-tables.ts",
      "get-my-profile.ts",
      "get-my-profile-summary.ts",
      "get-my-account-contact-status.ts",
      "list-my-upcoming-sessions.ts",
      "get-my-session-detail.ts",
      "list-my-orders.ts",
      "get-my-store-rewards-or-boosts.ts",
      "get-my-notifications-summary.ts",
      "list-product-drafts.ts",
      "get-product-draft.ts",
      "find-sessions.ts",
      "find-clubs.ts",
      "find-competitions.ts",
      "get-match-day-checklist.ts",
      "get-my-progress.ts",
      "echo.ts",
    ];

    for (const tool of readTools) {
      const src = readFileSync(`src/lib/mcp/tools/${tool}`, "utf8");
      const result = verifyReadOnlyTool(src);
      expect(result.violations, `Tool ${tool} violated read-only invariant`).toEqual([]);
      expect(result.ok).toBe(true);
    }
    for (const module of ["session-guidance-read.server.ts", "session-options-read.server.ts"]) {
      expect(verifyReadOnlyTool(readFileSync("src/lib/mcp/" + module, "utf8")).violations).toEqual([]);
    }
    const occupancySql = readFileSync("supabase/migrations/20260926120000_session_occupancy_aggregate.sql", "utf8");
    expect(occupancySql).toMatch(/STABLE\s+SECURITY DEFINER/i);
    const receipt = readFileSync("src/lib/store/free-reward-receipt.server.ts", "utf8");
    expect(verifyReadOnlyTool(receipt).violations).toEqual([]);
    const balanceSql = readFileSync(
      "supabase/migrations/20261124224000_omnicommerce_reward_balance_reconcile.sql",
      "utf8",
    );
    expect(balanceSql).toContain("RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER");
    expect(balanceSql).toMatch(/WHERE user_id\s*=\s*\(SELECT auth\.uid\(\)\)/);
    expect(balanceSql).toContain(
      "REVOKE ALL ON FUNCTION public.get_my_reward_points_balance() FROM PUBLIC, anon",
    );
    const receiptSql = readFileSync(
      "supabase/migrations/20261127100900_omnicommerce_free_reward_receipt.sql",
      "utf8",
    );
    expect(receiptSql).toContain("RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER");
    expect(receiptSql).toContain("actor uuid := auth.uid();");
    expect(receiptSql).toContain("WHERE user_id = actor");
    expect(receiptSql).toMatch(
      /REVOKE ALL ON FUNCTION public\.commerce_my_free_reward_receipt_v1\(uuid\)\s+FROM PUBLIC, anon, authenticated, service_role;/,
    );
    expect(receiptSql).toContain(
      "GRANT EXECUTE ON FUNCTION public.commerce_my_free_reward_receipt_v1(uuid) TO authenticated;",
    );
  });

  it("S-M02a negative control: verifyReadOnlyTool fails when a tool calls an unauthorized mutating RPC", () => {
    const maliciousToolSrc = `
      export default createTool(async ({ ctx }) => {
        await ctx.supabase.rpc("arbitrary_state_mutation", { arg: 1 });
        return { success: true };
      });
    `;
    const result = verifyReadOnlyTool(maliciousToolSrc);
    expect(result.ok).toBe(false);
    expect(result.violations).toContain("disallowed RPC call: arbitrary_state_mutation");

    const directWriteToolSrc = `
      export default createTool(async ({ ctx }) => {
        await ctx.supabase.from("products").insert({ name: "hacked" });
        return { success: true };
      });
    `;
    const writeResult = verifyReadOnlyTool(directWriteToolSrc);
    expect(writeResult.ok).toBe(false);
    expect(writeResult.violations).toContain(".insert() detected");
  });

  // ---------------- S-M03: Confirmation Gating ----------------
  it("S-M03: publication requires signed confirmation through the single atomic authority", () => {
    function ordered(source: string, needles: string[]) {
      let previous = -1;
      for (const needle of needles) {
        const next = source.indexOf(needle, previous + 1);
        expect(next, "Missing or out of order: " + needle).toBeGreaterThan(previous);
        previous = next;
      }
    }
    expect(publishSrc).toContain("confirm_token: z.string()");
    ordered(publishSrc, [
      "if (!confirm_token) {",
      "await previewProductPublication(",
      'return jsonResult({ ...preview, pending_field_patches }, "product_publish_preview")',
      "await publishProduct(",
      "{ productId: product_id, confirmToken: confirm_token }",
    ]);
    const fullAuthority = readFileSync("src/lib/store/product-authority.server.ts", "utf8");
    const begin = fullAuthority.indexOf("export async function publishProduct(");
    const end = fullAuthority.indexOf("export async function assertDuePublishReady(", begin);
    expect(begin).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(begin);
    const authority = fullAuthority.slice(begin, end);
    ordered(authority, [
      "await assertStaff(ctx)",
      'if (!token) throw new PublicationConfirmationError("publication_confirmation_required")',
      "verifyConfirmTokenEnvelope({",
      "actorId: ctx.userId",
      "target: input.productId",
      "if (!envelope.ok) throw",
      "await priorPublicationReceipt(",
      "if (envelope.expired) throw",
      "verifyConfirmToken({",
      "fingerprint: publicationFingerprint(input.productId, proof)",
      "if (!verified.ok) throw",
      "if (reasons.length) throw",
      "await supabaseAdmin.rpc(",
      '"publish_product_atomic" as never',
      "_confirmation: confirmation",
    ]);
    const migration = readFileSync(
      "supabase/migrations/20261127101000_omnicommerce_confirmed_publication.sql",
      "utf8",
    );
    ordered(migration, [
      "BEGIN;",
      "CREATE FUNCTION public.publish_product_atomic(",
      "INSERT INTO public.mcp_confirm_token_uses(nonce, actor_id, tool)",
      "IF NOT FOUND THEN RAISE EXCEPTION 'confirm_token_used'",
      "UPDATE public.products SET is_active=true,status='published',catalog_visible=true",
      "INSERT INTO public.store_audit_log(actor, action, entity, entity_id, before, after, idempotency_key, omni_product_request)",
      "REVOKE ALL ON FUNCTION public.publish_product_atomic(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;",
      "COMMIT;",
    ]);
  });

  it("S-M03: attach-product-media-with-confirmation requires explicit confirmation", () => {
    // Defaults confirm to false
    expect(attachSrc).toContain("confirm: z.boolean().default(false)");
    // Unconfirmed call returns preview with confirmation_required: true
    expect(attachSrc).toContain("confirmation_required: true");
    expect(attachSrc).toContain("if (!confirm) {");
    // Blocked on live product or unknown rights
    expect(attachSrc).toContain("live_product_blocked");
    expect(attachSrc).toContain("rights_confirmation_required");
  });

  // ---------------- S-M04: Idempotency & Audit Trails ----------------
  it("S-M04: mutating tools write store_audit_log", () => {
    // C2-06 re-pin (behaviour kept): the publish audit now lives in publishProduct (product-authority), which every
    // surface funnels through, so the MCP tool no longer names the action. Exactly one publish audit row is a
    // behaviour check in 022-s-publish-idempotent. Here the authority owns the action, the write and the outcome.
    const authority = readFileSync("src/lib/store/product-authority.server.ts", "utf8");
    expect(authority).toContain('const PUBLISH_AUDIT_ACTION = "store.product_publish"');
    expect(authority).toContain('from("store_audit_log").insert');
    expect(authority).toContain("logAdminMutation(");
    expect(authority).toContain("audit_failed");
  });

  // ---------------- S-M05: Catalog Guard & Service Role Protection ----------------
  it("S-M05: _store-catalog-guard protects all 10 store catalog tables", () => {
    const protectedTables = [
      "products",
      "product_variants",
      "product_images",
      "product_packages",
      "product_ai_drafts",
      "store_collections",
      "store_homepage_sections",
      "store_versions",
      "store_deployment",
      "store_audit_log",
    ];

    for (const tbl of protectedTables) {
      expect(isProtectedStoreTable(tbl)).toBe(true);
    }
    expect(isProtectedStoreTable("profiles")).toBe(false);
  });

  it("S-M05: generic admin mutation tools enforce requireAdmin and reject protected store tables", () => {
    for (const src of [adminInsertSrc, adminUpdateSrc, adminDeleteSrc]) {
      expect(src).toContain("requireAdmin(ctx)");
      expect(src).toContain("isProtectedStoreTable(input.table)");
      expect(src).toContain("STORE_CATALOG_GUARD_MESSAGE");
    }
  });
});
