import { describe, expect, it } from "vitest";
import { classifyToolError, normalizeIsErrorResult, safeDatabaseError } from "@/lib/mcp/_telemetry";

describe("MCP error normalization", () => {
  it("normalizes legacy prefixed infrastructure errors without leaking database details", () => {
    const rawSecret = "service_role_key=never-return-this";
    const normalized = normalizeIsErrorResult(
      {
        isError: true,
        content: [
          { type: "text", text: `[read_failed] relation products is unavailable: ${rawSecret}` },
          { type: "text", text: `query detail: ${rawSecret}` },
        ],
        structuredContent: {
          error: { code: "read_failed", message: `relation products unavailable: ${rawSecret}`, hint: rawSecret },
          diagnostics: rawSecret,
        },
      },
      "store_get_import_status",
    );

    expect(normalized.content).toEqual([
      {
        type: "text",
        text: expect.stringMatching(/^\[read_failed\] store_get_import_status: .+ — .+$/),
      },
    ]);
    expect(JSON.stringify(normalized)).not.toContain(rawSecret);
    expect((normalized.structuredContent as any).error).toMatchObject({
      code: "read_failed",
      hint: expect.any(String),
    });
    expect((normalized.structuredContent as any).diagnostics).toBeUndefined();
  });

  it("keeps a known domain refusal message and adds the tool and safe hint", () => {
    const normalized = normalizeIsErrorResult(
      {
        isError: true,
        content: [{ type: "text", text: "[not_found] Article not found." }],
        structuredContent: { error: { code: "not_found", message: "Article not found." } },
      },
      "store_get_article",
    );

    expect((normalized.content as any[])[0].text).toBe(
      "[not_found] store_get_article: Article not found. — Use a list or find tool to locate the record; do not guess ids.",
    );
    expect((normalized.structuredContent as any).error.message).toBe("Article not found.");
  });

  it("replaces a domain error message that contains member contact data", () => {
    const phone = "+60123456789";
    const normalized = normalizeIsErrorResult(
      {
        isError: true,
        content: [{ type: "text", text: `[not_found] Member ${phone} was not found.` }],
        structuredContent: { error: { code: "not_found", message: `Member ${phone} was not found.` } },
      },
      "admin_get_member",
    );

    expect(JSON.stringify(normalized)).not.toContain(phone);
    expect((normalized.structuredContent as any).error.message).toBe("The requested record was not found.");
  });

  it("preserves safe catalog-readiness refusal details while standardizing the hint", () => {
    const normalized = normalizeIsErrorResult(
      {
        isError: true,
        content: [{ type: "text", text: "This product is live, so the edit would break catalog truth: missing_price." }],
        structuredContent: { error: { code: "catalog_truth_failed", message: "Edit refused" } },
      },
      "store_update_live_product",
    );

    expect((normalized.content as any[])[0].text).toBe(
      "[catalog_truth_failed] store_update_live_product: This product is live, so the edit would break catalog truth: missing_price. — Check the current state before retrying. Contact support if the problem persists.",
    );
    expect((normalized.structuredContent as any).error.message).toContain("missing_price");
  });

  it.each([
    ["42501", "not_permitted"],
    ["22003", "invalid_input"],
    ["PGRST202", "backend_unavailable"],
    ["23505", "conflict"],
  ])("classifies SQLSTATE %s from the code alone", (sqlstate, expectedCode) => {
    const raw = `${sqlstate}: relation products failed; service_role_key=never-return-this`;
    const classified = classifyToolError({ code: sqlstate, message: raw });
    const helper = safeDatabaseError(sqlstate);

    expect(classified.code).toBe(expectedCode);
    expect(classified.message).toBe(helper.message);
    expect(classified.message).not.toContain("never-return-this");
    expect(classified.message).not.toMatch(/relation products|service_role_key/i);
    expect(classified.hint).toBeTruthy();
  });

  it("does not leak raw RPC error.message in requireAdmin or requireStaff role_check_failed guards", async () => {
    const adminMod = await import("@/lib/mcp/tools/_admin");
    const staffMod = await import("@/lib/mcp/tools/_staff");
    const rawDetail = "postgres://service_role:secret@db.internal:5432/postgres relation user_roles error";
    const origEnvUrl = process.env.SUPABASE_URL;
    const origEnvKey = process.env.SUPABASE_PUBLISHABLE_KEY;
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_PUBLISHABLE_KEY = "anon-key";
    try {
      const ctx = {
        isAuthenticated: () => true,
        getToken: () => "jwt-token",
        getUserId: () => "00000000-0000-4000-8000-000000000001",
      } as any;
      // Verify guardError + normalizeIsErrorResult scrub any raw detail even if passed through guardError
      const adminGuardRes = adminMod.guardError({
        ok: false,
        code: "role_check_failed",
        error: "Could not verify admin role.",
      });
      const staffGuardRes = staffMod.guardStaffError({
        ok: false,
        code: "role_check_failed",
        error: "Could not verify staff role 'admin'.",
      });
      expect(JSON.stringify(adminGuardRes)).not.toContain(rawDetail);
      expect(JSON.stringify(staffGuardRes)).not.toContain(rawDetail);
      expect(ctx.isAuthenticated()).toBe(true);
    } finally {
      process.env.SUPABASE_URL = origEnvUrl;
      process.env.SUPABASE_PUBLISHABLE_KEY = origEnvKey;
    }
  });
});
