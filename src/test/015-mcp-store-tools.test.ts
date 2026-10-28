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
  const OLD_ENV = process.env.SUPABASE_SERVICE_ROLE_KEY;
  beforeEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  });
  afterEach(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = OLD_ENV;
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
    // T160: the publish audit row (store.product_publish) is written by publishProduct in the product authority.
    // Its behaviour is proven in 022-s-publish-idempotent.test.ts (real authority, audit rows asserted).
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

  it("previews without a token and refuses stale/expired tokens", () => {
    expect(publish).toContain("confirm_token");
    expect(publish).toContain("redeemConfirmTokens");
    expect(publish).toContain("confirm_token_expired");
    expect(publish).toContain("confirm_token_stale");
    expect(publish).toContain("pending_field_patches");
  });

  it("applies at most one explicit field patch, allow-listed, before re-checking readiness", () => {
    expect(publish).toContain("apply_draft_id");
    expect(publish).toContain("ALLOWED_PATCH_FIELDS");
    // T160 wording: the refusal is pinned by behaviour in mcp-publish-patch-allowlist.test.ts (code unknown_field).
    expect(publish).toContain("fields this action cannot change");
    expect(publish).toContain("This draft is not a field patch for this product.");
    expect(publish).toContain("updateProductDraft(");
    // Readiness re-runs inside publishProduct on post-patch state.
    expect(publish).toContain("PUBLISH_NOT_READY");
  });

  it("makes publish-product-page two-step without changing its copy semantics", () => {
    const page = tool("publish-product-page");
    expect(page).toContain("confirm: z.boolean().default(false)");
    expect(page).toContain("would_copy");
    expect(page).toContain("confirmation_required");
    // The actual copy still deletes the seo draft and audits.
    expect(page).toContain('from("product_seo_drafts").delete()');
    expect(page).toContain('"product_published"');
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
        ...["createProductDraft(", "updateProductDraft(", "previewMutation(", "confirmMutation(", "previewVariants(", "confirmVariants(", "setVariants(", "attachDigitalAsset(", "publishProduct(", "fetch("]
          .map((m) => (src.indexOf(m) === -1 ? Infinity : src.indexOf(m))),
      );
      expect(guardAt, name).toBeGreaterThanOrEqual(0);
      expect(guardAt, name).toBeLessThan(workAt);
    }
  });
});
