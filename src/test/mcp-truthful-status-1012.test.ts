/**
 * Phase D v5 (2026-10-12, found by calling the live MCP tools):
 *  1. admin_diagnose_product said "Not active/published — not on storefront."
 *     on a product that IS active + published (status "pass"): the note was
 *     unconditional, so the tool contradicted itself.
 *  2. get_session_brief told a joined player "You're in … arrive 15 min early"
 *     for a session that ended five days earlier. The brief never looked at the
 *     clock or a cancelled status.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn(),
  requireStaff: vi.fn(async () => ({ ok: true })),
  guardStaffError: vi.fn(),
  supabaseServiceRole: vi.fn(),
  supabaseForUser: vi.fn(),
  errorResult: vi.fn((message: string, code = "tool_error") => ({ isError: true, structuredContent: { error: { code, message } } })),
  jsonResult: vi.fn((payload: unknown) => ({ structuredContent: payload })),
  prayerContextFor: vi.fn(async () => ({ note: "prayer note" })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => mocks);
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: mocks.requireStaff,
  guardStaffError: mocks.guardStaffError,
  STORE_ROLES: ["admin"],
}));
vi.mock("@/lib/mcp/tools/_prayer-context", () => ({ prayerContextFor: mocks.prayerContextFor }));

import diagnoseTool from "@/lib/mcp/tools/admin-diagnose-product";
import briefTool from "@/lib/mcp/tools/get-session-brief";

const ctx = {
  isAuthenticated: () => true,
  getToken: () => "t",
  getUserId: () => "me",
} as unknown as ToolContext;

function db(plans: Record<string, { data: unknown; error: unknown }>) {
  return {
    from: (table: string) => {
      const read = plans[table] ?? { data: null, error: null };
      const q: any = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => read,
        then: (res: (v: unknown) => unknown) => Promise.resolve(read).then(res),
      };
      return q;
    },
  };
}

const run = async (tool: any, input: unknown) =>
  (await tool.handler(input, ctx)).structuredContent as any;

describe("admin_diagnose_product: no contradicting note", () => {
  beforeEach(() => vi.clearAllMocks());
  const product = (over: Record<string, unknown>) => ({
    id: "p1", title: "T", slug: "t", is_active: true, status: "published",
    price_cents: 1900, currency: "MYR", metadata: {}, product_variants: [{ stock: 5 }],
    product_images: [{ id: "i" }], product_kind: "digital_download", ...over,
  });

  it("a live product has no 'not on storefront' note", async () => {
    mocks.supabaseServiceRole.mockReturnValue(db({ products: { data: product({}), error: null } }));
    const out = await run(diagnoseTool, { product_id: "00000000-0000-0000-0000-000000000001" });
    const check = out.checks.find((c: any) => c.key === "active_and_published");
    expect(check.status).toBe("pass");
    expect(check.note).toBeUndefined();
  });

  it("NEGATIVE CONTROL: a draft still warns it is not on the storefront", async () => {
    mocks.supabaseServiceRole.mockReturnValue(db({ products: { data: product({ status: "draft", is_active: false }), error: null } }));
    const out = await run(diagnoseTool, { product_id: "00000000-0000-0000-0000-000000000001" });
    const check = out.checks.find((c: any) => c.key === "active_and_published");
    expect(check.status).toBe("warn");
    expect(check.note).toMatch(/not on storefront/);
  });
});

describe("get_session_brief: next action follows the clock", () => {
  beforeEach(() => vi.clearAllMocks());
  const DAY = 86_400_000;
  const session = (startOffsetMs: number, over: Record<string, unknown> = {}) => ({
    id: "s1", title: "Futsal", start_at: new Date(Date.now() + startOffsetMs).toISOString(),
    end_at: new Date(Date.now() + startOffsetMs + 2 * 3_600_000).toISOString(),
    capacity: 16, fee_cents: 500, currency: "MYR", status: "scheduled", sports: { name: "Futsal" }, ...over,
  });
  const brief = async (s: unknown, parts: unknown[]) => {
    mocks.supabaseForUser.mockReturnValue(db({ sessions: { data: s, error: null }, session_participants: { data: parts, error: null } }));
    return run(briefTool, { session_id: "00000000-0000-0000-0000-000000000002" });
  };
  const joined = [{ user_id: "me", status: "joined", attended_at: null }];

  it("a joined player on an ENDED session is not told to arrive early", async () => {
    const out = await brief(session(-5 * DAY), joined);
    expect(out.next_action).not.toMatch(/arrive 15 min early/);
    expect(out.next_action).toMatch(/ended/i);
    expect(out.qr_check_in.status).toBe("ended");
  });

  it("a non-member on an ENDED session is not offered a spot", async () => {
    const out = await brief(session(-5 * DAY), []);
    expect(out.next_action).not.toMatch(/confirm to join/);
    expect(out.next_action).toMatch(/ended/i);
  });

  it("a CANCELLED session says so", async () => {
    const out = await brief(session(DAY, { status: "cancelled" }), joined);
    expect(out.next_action).toMatch(/cancelled/i);
  });

  it("a session the host closed early (status completed) counts as ended", async () => {
    const out = await brief(session(DAY, { status: "completed" }), joined);
    expect(out.next_action).toMatch(/ended/i);
  });

  it("NEGATIVE CONTROL: an upcoming joined session keeps the arrive-early guidance", async () => {
    const out = await brief(session(DAY), joined);
    expect(out.next_action).toMatch(/arrive 15 min early/);
    expect(out.qr_check_in.status).toBe("pending");
  });
});
