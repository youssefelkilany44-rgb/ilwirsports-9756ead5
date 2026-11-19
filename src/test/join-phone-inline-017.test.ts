/**
 * Spec 017 FR-017-60 / FR-017-61 — owner report 2026-10-07: tapping Join
 * without a number showed "Add your number before joining your first session"
 * as an error toast. Now the page captures the number inline and the admin
 * MCP can read members' numbers (audited).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ToolContext } from "@lovable.dev/mcp-js";

const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");

describe("session page: PHONE_REQUIRED opens the inline sheet, not an error", () => {
  const page = read("src/routes/sessions.$sessionId.tsx");
  it("routes PHONE_REQUIRED to the add-number sheet BEFORE the generic refusal toast", () => {
    const branch = page.indexOf('refusalCode === "PHONE_REQUIRED"');
    const generic = page.indexOf("if (isJoinRefusalCode(refusalCode))");
    expect(branch).toBeGreaterThan(0);
    expect(branch).toBeLessThan(generic);
    expect(page.slice(branch, generic)).toContain("setShowPhoneSheet(true)");
    expect(page.slice(branch, generic)).not.toContain("toast.error");
  });
  it("renders the sheet on the same page and joins from it", () => {
    expect(page).toContain("<AddPhoneToJoinSheet");
    // R216: the resume handler now preserves the selected lineup position,
    // handles paid/free joins separately and never blindly books twice.
    expect(page).toContain("onSavedJoin={() => void resumeJoinAfterProfile()}");
    expect(page).toContain("async function resumeJoinAfterProfile()");
    expect(page).toContain("await doJoin();");
    expect(page).toContain("await doJoin({ deferProfileSheet: true, deferPaymentChoice: true });");
  });
});

describe("AddPhoneToJoinSheet: mobile keyboard + premium states", () => {
  const sheet = read("src/components/sessions/AddPhoneToJoinSheet.tsx");
  it("uses the phone keypad and OS autofill", () => {
    expect(sheet).toContain('type="tel"');
    expect(sheet).toContain('inputMode="tel"');
    expect(sheet).toContain('autoComplete="tel"');
    expect(sheet).toContain("repositionInputs");
  });
  it("has edit → saving → saved → join-now states and a live region", () => {
    for (const id of ["add-phone-input", "add-phone-save", "add-phone-join-now", "add-phone-saved-value"]) {
      expect(sheet).toContain(id);
    }
    expect(sheet).toContain('aria-live="polite"');
    expect(sheet).toContain("motion-safe:animate-pulse");
  });
});

describe("validateMobileNumber", () => {
  it("accepts Malaysian local + international formats and normalises to E.164", async () => {
    const { validateMobileNumber } = await import("@/lib/my-phone.functions");
    expect(validateMobileNumber("012-345 6789")).toEqual({ ok: true, e164: "+60123456789" });
    expect(validateMobileNumber("+60 17-924 2617")).toEqual({ ok: true, e164: "+60179242617" });
    expect(validateMobileNumber("+44 7911 123456").ok).toBe(true);
  });
  it("rejects junk with a readable reason", async () => {
    const { validateMobileNumber } = await import("@/lib/my-phone.functions");
    for (const bad of ["", "abc", "123", "+60123"]) {
      const r = validateMobileNumber(bad);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message.length).toBeGreaterThan(5);
    }
  });
  it("server fn writes only the caller's own row", () => {
    const src = read("src/lib/my-phone.functions.ts");
    expect(src).toContain("requireSupabaseAuth");
    expect(src).toContain('.update({ phone: v.e164 }).eq("id", userId)');
    expect(src).not.toContain("supabaseAdmin");
  });
  it("all 7 locales have the sheet copy", () => {
    const i18n = read("src/lib/i18n.tsx");
    const m = i18n.match(/"sessions\.phoneSheet\.title": (\[[^\]]+\])/);
    expect(m).toBeTruthy();
    expect(JSON.parse(m![1])).toHaveLength(7);
  });
});

// ── admin_user_contact_directory ─────────────────────────────────────────────
const adminMocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn((g: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: g.error }],
    structuredContent: { error: { code: g.code } },
    isError: true,
  })),
  supabaseServiceRole: vi.fn(),
  jsonResult: vi.fn((payload: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(payload) }], structuredContent: payload })),
  errorResult: vi.fn((message: string, code: string) => ({ content: [{ type: "text" as const, text: message }], structuredContent: { error: { code } }, isError: true })),
}));
const auditMock = vi.hoisted(() => ({ logAdminMutation: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/lib/mcp/tools/_admin", () => adminMocks);
vi.mock("@/lib/mcp/tools/_admin-audit", () => auditMock);

const ctx = { isAuthenticated: () => true, getToken: () => "t", getUserId: () => "admin-1" } as unknown as ToolContext;

function fakeProfiles(rows: any[]) {
  const q: any = {};
  for (const k of ["select", "order", "range", "eq", "in", "not", "neq", "or"]) q[k] = vi.fn(() => q);
  q.then = (res: any) => res({ data: rows, error: null, count: rows.length });
  adminMocks.supabaseServiceRole.mockReturnValue({ from: vi.fn(() => q) });
  return q;
}

describe("admin_user_contact_directory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  it("refuses non-admins", async () => {
    adminMocks.requireAdmin.mockResolvedValue({ ok: false, code: "forbidden", error: "Admin access required" });
    const tool = (await import("@/lib/mcp/tools/admin-user-contact-directory")).default as any;
    const r = await tool.handler({ limit: 50, offset: 0, purpose: "test" }, ctx);
    expect(r.isError).toBe(true);
    expect(adminMocks.supabaseServiceRole).not.toHaveBeenCalled();
  });
  it("returns full numbers + wa.me links and audits the lookup without the numbers", async () => {
    adminMocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-1" });
    fakeProfiles([
      { id: "u1", username: "ali", display_name: "Ali", city: "KL", phone: "+60123456789", phone_verified_at: null },
      { id: "u2", username: "abu", display_name: "Abu", city: "PJ", phone: null, phone_verified_at: null },
    ]);
    const tool = (await import("@/lib/mcp/tools/admin-user-contact-directory")).default as any;
    const r = await tool.handler({ limit: 50, offset: 0, purpose: "venue change" }, ctx);
    const out = r.structuredContent;
    expect(out.members[0]).toMatchObject({ phone: "+60123456789", whatsapp_link: "https://wa.me/60123456789" });
    expect(out.members[1].phone).toBeNull();
    expect(out.with_phone).toBe(1);
    expect(auditMock.logAdminMutation).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(auditMock.logAdminMutation.mock.calls[0]);
    expect(logged).toContain("venue change");
    expect(logged).not.toContain("60123456789");
  });
});
