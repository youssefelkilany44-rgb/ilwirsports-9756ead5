/**
 * Spec 015 T042 / FR-B02+FR-B04 — MCP store tools via the product authority.
 *
 * - The two-step confirm token is pure: issue/verify round-trips, expiry and
 *   tamper are refused, and a changed fingerprint reads as stale (the "re-run
 *   readiness" binding).
 * - Tool contracts are pinned at the source (MCP tool modules need the MCP
 *   runtime, so behavior runs in Phase D): staff guard, authority
 *   delegation, audit on every write, two-step shapes, and descriptions that
 *   never instruct inventing catalog truth.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CONFIRM_TOKEN_TTL_MS,
  fingerprintConfirmState,
  issueConfirmToken,
  verifyConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const tool = (name: string) => read(`src/lib/mcp/tools/${name}.ts`);
const INDEX = read("src/lib/mcp/index.ts");

const PID = "11111111-2222-4333-8444-555555555555";
const ACTOR = "99999999-2222-4333-8444-555555555555";
const TOOL = "store_publish_product_with_confirmation";
const FP = fingerprintConfirmState({ reasons: [], title: "Tee", price_cents: 100 });

describe("T042 confirm tokens — bind preview, expire, refuse tamper", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("round-trips a fresh token", () => {
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP });
    const out = verifyConfirmToken({ token, actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.nonce.length).toBeGreaterThan(8);
  });

  it("refuses expired tokens", () => {
    const token = issueConfirmToken({
      actorId: ACTOR,
      tool: TOOL,
      target: PID,
      fingerprint: FP,
      nowMs: Date.now() - CONFIRM_TOKEN_TTL_MS - 1000,
    });
    expect(
      verifyConfirmToken({ token, actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP }),
    ).toEqual({ ok: false, code: "confirm_token_expired" });
  });

  it("reads a changed fingerprint as stale (the re-run-readiness binding)", () => {
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP });
    const changed = fingerprintConfirmState({ reasons: ["missing_price"], title: "Tee", price_cents: 100 });
    expect(changed).not.toBe(FP);
    expect(
      verifyConfirmToken({ token, actorId: ACTOR, tool: TOOL, target: PID, fingerprint: changed }),
    ).toEqual({ ok: false, code: "confirm_token_stale" });
  });

  it("refuses cross-target, cross-actor and cross-tool replay, and tampered signatures", () => {
    const token = issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP });
    const other = "22222222-2222-4333-8444-555555555555";
    expect(
      verifyConfirmToken({ token, actorId: ACTOR, tool: TOOL, target: other, fingerprint: FP }),
    ).toEqual({ ok: false, code: "confirm_token_invalid" });
    expect(
      verifyConfirmToken({ token, actorId: other, tool: TOOL, target: PID, fingerprint: FP }),
    ).toEqual({ ok: false, code: "confirm_token_invalid" });
    expect(
      verifyConfirmToken({ token, actorId: ACTOR, tool: "store_refund_order", target: PID, fingerprint: FP }),
    ).toEqual({ ok: false, code: "confirm_token_invalid" });
    const tampered = token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
    expect(
      verifyConfirmToken({ token: tampered, actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP }).ok,
    ).toBe(false);
    expect(
      verifyConfirmToken({ token: "not-a-token", actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP }),
    ).toEqual({ ok: false, code: "confirm_token_invalid" });
  });

  it("fails closed without a signing key", () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(() =>
      issueConfirmToken({ actorId: ACTOR, tool: TOOL, target: PID, fingerprint: FP }),
    ).toThrow(/service key not configured/);
  });
});

describe("T042 new tools — staff guard, authority delegation, audit", () => {
  const tools = [
    "store-create-product-draft",
    "store-update-product-draft",
    "store-set-variants",
    "store-attach-digital-asset",
    "store-publish-product-with-confirmation",
  ];

  it("names match file, index, and verb_noun convention", () => {
    for (const name of tools) {
      const src = tool(name);
      // 021 T040: the draft tool names itself through a TOOL constant; the quoted value must still match the file name.
      expect(src).toContain(`"${name.replace(/-/g, "_")}"`);
      expect(INDEX).toContain(`./tools/${name}`);
    }
  });

  it("every tool requires store staff before touching anything", () => {
    for (const name of tools) {
      const src = tool(name);
      expect(src, name).toContain("requireStaff(ctx, STORE_ROLES)");
      expect(src, name).toContain("guardStaffError(guard)");
    }
  });

  it("every write delegates to the product authority and is audited", () => {
    expect(tool("store-create-product-draft")).toContain("createProductDraft(");
    // 021 T040 disposition: the draft write goes through the preview/confirm protocol, and the single audit
    // row is written by the database, so the tool no longer adds its own store.product_draft_update row.
    expect(tool("store-update-product-draft")).toContain("confirmMutation(");
    expect(tool("store-update-product-draft")).not.toContain("logAdminMutation");
    // 021 T042 disposition: the variant set goes through the preview/confirm protocol; the single audit row is
    // written by confirm_store_variant_set in the same transaction, so the tool adds no second audit.
    expect(tool("store-set-variants")).toContain("confirmVariants(");
    expect(tool("store-set-variants")).not.toContain("logAdminMutation");
    expect(tool("store-attach-digital-asset")).toContain("attachDigitalAsset(");
    // T160: the attach audit row is written by attachDigitalAsset (store.product_asset_attach), proven by
    // behaviour in mcp-attach-digital-asset-authority-audit.test.ts. The tool must not add a second row.
    expect(tool("store-attach-digital-asset")).not.toContain("logAdminMutation");
    expect(tool("store-publish-product-with-confirmation")).toContain("publishProduct(");
    // Publication delegates to the authority's atomic SQL receipt. The adapter
    // adds neither another audit row nor a separately consumed publication nonce.
    // Real authority/receipt behavior is covered by the 022/038 suites.
    expect(tool("store-publish-product-with-confirmation")).not.toContain("logAdminMutation");
  });

  it("descriptions never instruct inventing catalog truth", () => {
    for (const name of tools) {
      const src = tool(name);
      expect(src, name).toContain("Never invent");
      expect(src, name).not.toMatch(/guess|make up|assume the/i);
    }
  });

  it("digital attach reuses the T021 policy (allow-list + 200 MB + SSRF guard)", () => {
    const src = tool("store-attach-digital-asset");
    expect(src).toContain("assertSafeUrl");
    expect(src).toContain("validateDigitalAssetFile");
    expect(src).toContain("buildDigitalAssetPath");
    expect(src).toContain("store-digital");
    // A failed attach cleans up the uploaded bytes — no orphaned objects.
    expect(src).toContain(".remove([path])");
  });
});

describe("T042 publish flow — two-step token, patch application, preview-first page", () => {
  const publish = tool("store-publish-product-with-confirmation");
  // Ignore formatting while preserving exact calls, fields and separate token scopes.
  const compactPublish = publish.replace(/\s+/g, "").replace(/,(?=[)\]}])/g, "");

  it("delegates preview, confirmation and committed retry to the shared publication authority", () => {
    expect(publish).toContain("confirm_token");
    expect(publish).toContain("redeemConfirmTokens");
    expect(publish).toContain("confirm_token_expired");
    expect(publish).toContain("confirm_token_stale");
    expect(publish).toContain("pending_field_patches");
    expect(compactPublish).toContain("previewProductPublication({productId:product_id},ctxLike)");
    expect(compactPublish).toContain("publishProduct({productId:product_id,confirmToken:confirm_token},ctxLike)");
    expect(compactPublish).toContain("committed_published:row.committed_published");
    expect(compactPublish).toContain("read_back:row.read_back");
    const normalFlowAt = compactPublish.indexOf("const{previewProductPublication");
    expect(normalFlowAt).toBeGreaterThanOrEqual(0);
    const normalFlow = compactPublish.slice(normalFlowAt);
    expect(normalFlow).not.toContain("redeemConfirmTokens(");
    expect(normalFlow).not.toContain('from("mcp_confirm_token_uses")');
  });

  it("applies at most one explicit allow-listed field patch under a distinct signed intent", () => {
    expect(publish).toContain("apply_draft_id");
    expect(publish).toContain("ALLOWED_PATCH_FIELDS");
    // T160 wording: the refusal is pinned by behaviour in mcp-publish-patch-allowlist.test.ts (code unknown_field).
    expect(publish).toContain("fields this action cannot change");
    expect(publish).toContain("This draft is not a field patch for this product.");
    expect(publish).toContain("confirmMutation(");
    expect(publish).toContain("apply_field_patch_only");
    expect(publish).toContain('const FIELD_PATCH_TOOL = "store_apply_product_field_patch"');
    expect(compactPublish).toContain("tool:FIELD_PATCH_TOOL");
    expect(compactPublish).toContain("field_patch_applied:true,published:false");
    // Publication requires a fresh preview of the resulting state.
    expect(publish).toContain("PUBLISH_NOT_READY");
  });

  it("binds page-content approval to its author and source, then verifies content and audit readback separately from activation", () => {
    const page = tool("publish-product-page");
    expect(page).toContain("confirm: z.boolean().default(false)");
    expect(page).toContain("confirmation_required");
    expect(page).toContain("Only the author may publish this page section draft.");
    expect(page).toMatch(/created_by\s*!==\s*guard\.userId/);
    expect(page).toContain("source, reason:input.reason??null, product_id:input.product_id,diff_hash:");
    expect(page).toContain("verifyConfirmToken({");
    expect(page).toContain("actorId:guard.userId,tool:TOOL,target");
    expect(page).toContain("previewMutation(mutation,authority)");
    expect(page).toContain("confirmMutation({...mutation,diffHash:input.diff_hash},authority)");
    expect(page).toContain("readback_mismatch");
    expect(page).toContain("audit_receipt_unverified");
    expect(page).toContain("activation_unchanged:true");
    expect(page).toContain("activation remains store_publish_product_with_confirmation");
    expect(page).not.toContain("publishProduct(");
  });

  it("non-staff callers are denied (unit-shaped guard contract)", () => {
    // requireStaff returns ok:false for unauthenticated contexts; every tool
    // returns guardStaffError before any import or service call. Pinned here
    // so a future edit cannot move the guard below the work.
    for (const name of [
      "store-create-product-draft",
      "store-update-product-draft",
      "store-set-variants",
      "store-attach-digital-asset",
      "store-publish-product-with-confirmation",
    ]) {
      const src = tool(name);
      const guardAt = src.indexOf("requireStaff(ctx, STORE_ROLES)");
      const workAt = Math.min(
        ...["createProductDraft(", "updateProductDraft(", "previewMutation(", "confirmMutation(", "previewVariants(", "confirmVariants(", "setVariants(", "attachDigitalAsset(", "previewProductPublication(", "publishProduct(", "fetch("]
          .map((m) => (src.indexOf(m) === -1 ? Infinity : src.indexOf(m))),
      );
      expect(guardAt, name).toBeGreaterThanOrEqual(0);
      expect(guardAt, name).toBeLessThan(workAt);
    }
  });
});
