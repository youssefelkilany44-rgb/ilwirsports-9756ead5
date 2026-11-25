import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import {
  isProtectedStoreTable,
  STORE_CATALOG_GUARD_MESSAGE,
} from "@/lib/mcp/tools/_store-catalog-guard";

describe("MCP Boundary Audit — Spec 006 S-M01…S-M05", () => {
  const indexSrc = readFileSync("src/lib/mcp/index.ts", "utf8");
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
  it("S-M01: every tool is registered exactly once with strict helper isolation", () => {
    const allFiles = readdirSync("src/lib/mcp/tools");
    const nonHelpers = allFiles.filter((f) => !f.startsWith("_") && f.endsWith(".ts"));
    expect(nonHelpers.length).toBeGreaterThanOrEqual(150);
    const registered =
      indexSrc
        .match(/tools:\s*wrapTools\(\[\s*([\s\S]*?)\s*\]\)/)?.[1]
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean) ?? [];
    expect(registered).toHaveLength(nonHelpers.length);
    expect(new Set(registered).size).toBe(nonHelpers.length);
    const imported = new Map<string, string>(
      Array.from(indexSrc.matchAll(/import\s+(\w+)\s+from\s+["']\.\/tools\/([^"']+)["']/g), (m) => [
        m[2].replace(/\.ts$/, ""),
        m[1],
      ]),
    );
    for (const file of nonHelpers) {
      expect(registered).toContain(imported.get(file.replace(/\.ts$/, "")));
    }
    for (const file of allFiles.filter((f) => f.startsWith("_") && f.endsWith(".ts"))) {
      expect(imported.has(file.replace(/\.ts$/, ""))).toBe(false);
    }

    for (const file of nonHelpers) {
      const stem = file.replace(/\.ts$/, "");
      expect(indexSrc).toContain(`./tools/${stem}`);
    }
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
    // Caller-owned scalar balance; STABLE and grant-restricted in the reconciliation migration.
    "get_my_reward_points_balance",
    // Visibility-scoped STABLE aggregate, with no roster identifiers.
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
      "get-session-brief.ts",
      "get-my-qr-check-in-status.ts",
      "get-my-progress.ts",
      "echo.ts",
    ];

    for (const tool of readTools) {
      const src = readFileSync(`src/lib/mcp/tools/${tool}`, "utf8");
      const result = verifyReadOnlyTool(src);
      expect(result.violations, `Tool ${tool} violated read-only invariant`).toEqual([]);
      expect(result.ok).toBe(true);
    }
    const shared = verifyReadOnlyTool(
      readFileSync("src/lib/mcp/session-guidance-read.server.ts", "utf8"),
    );
    expect(shared.violations).toEqual([]);
    expect(shared.ok).toBe(true);
    const rewardRpc = readFileSync(
      "supabase/migrations/20261124224000_omnicommerce_reward_balance_reconcile.sql",
      "utf8",
    );
    expect(rewardRpc).toContain("RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER");
    expect(rewardRpc).toMatch(/WHERE user_id\s*=\s*\(SELECT auth\.uid\(\)\)/);
    const occupancyRpc = readFileSync(
      "supabase/migrations/20260926120000_session_occupancy_aggregate.sql",
      "utf8",
    );
    expect(occupancyRpc).toMatch(/STABLE\s+SECURITY DEFINER\s+SET search_path = ''/);
    expect(occupancyRpc).toContain("p.status IN ('joined', 'attended')");
    expect(occupancyRpc).toContain("public.can_view_session(s.id, auth.uid())");
    expect(occupancyRpc).toContain("RETURNS TABLE(session_id uuid, joined_count integer)");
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
  it("S-M03: store_publish_product_with_confirmation requires explicit confirmation", () => {
    // Confirmation is a second call carrying the token from the preview.
    expect(publishSrc).toContain("confirm_token: z.string()");
    // Unconfirmed call returns a preview and does not publish.
    expect(publishSrc).toContain("if (!confirm_token) {");
    expect(publishSrc).toContain("product_publish_preview");
    // The token is verified against fresh state before anything mutates.
    expect(publishSrc).toContain("redeemConfirmTokens(");
    expect(publishSrc).toContain("if (!redeemed.ok) {");
    // Publish (the only mutation) happens after both gates.
    const previewIdx = publishSrc.indexOf("if (!confirm_token) {");
    const verifyIdx = publishSrc.indexOf("if (!redeemed.ok) {");
    const publishIdx = publishSrc.indexOf("await publishProduct(");
    expect(verifyIdx).toBeGreaterThan(previewIdx);
    expect(publishIdx).toBeGreaterThan(verifyIdx);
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
