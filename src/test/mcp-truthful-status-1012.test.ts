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
  errorResult: vi.fn((message: string, code = "tool_error") => ({
    isError: true,
    structuredContent: { error: { code, message } },
  })),
  jsonResult: vi.fn((payload: unknown) => ({ structuredContent: payload })),
  prayerContextFor: vi.fn(async () => ({
    qibla: null,
    mosque: null,
    confidence: "unknown",
    note: "prayer note",
    deen_link: "/deen",
  })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => mocks);
vi.mock("@/lib/mcp/tools/_staff", () => ({
  requireStaff: mocks.requireStaff,
  guardStaffError: mocks.guardStaffError,
  STORE_ROLES: ["admin"],
}));
vi.mock("@/lib/mcp/tools/_prayer-context", () => ({ prayerContextFor: mocks.prayerContextFor }));
// This regression checks diagnosis wording, not the public feed transport.
vi.mock("@/lib/store-feed.server", () => ({
  loadFeedItems: vi.fn(async () => ({ items: [], skipped: [], error: null })),
}));

import diagnoseTool from "@/lib/mcp/tools/admin-diagnose-product";
import briefTool from "@/lib/mcp/tools/get-session-brief";

const ACTOR = "11111111-1111-4111-8111-111111111111";
const SESSION = "44444444-4444-4444-8444-444444444444";
const HOST = "33333333-3333-4333-8333-333333333333";
const ctx = {
  isAuthenticated: () => true,
  getToken: () => "t",
  getUserId: () => ACTOR,
} as unknown as ToolContext;

function db(plans: Record<string, { data: unknown; error: unknown }>) {
  return {
    async rpc(name: string, args: { _session_ids: string[] }) {
      expect(name).toBe("get_session_occupancy");
      expect(args._session_ids).toEqual([SESSION]);
      const source = plans.session_participants;
      if (source?.error) return { data: null, error: source.error };
      const rows = (Array.isArray(source?.data) ? source.data : []) as Record<string, unknown>[];
      return {
        data: [
          {
            session_id: SESSION,
            joined_count: rows.filter(
              (row) =>
                row.session_id === SESSION &&
                (row.status === "joined" || row.status === "attended"),
            ).length,
          },
        ],
        error: null,
      };
    },
    from: (table: string) => {
      const read = plans[table] ?? { data: null, error: null };
      let columns = "";
      let exact = false;
      let limit = Number.MAX_SAFE_INTEGER;
      const filters: Record<string, unknown> = {};
      function projected(single: boolean) {
        if (table !== "sessions" && table !== "session_participants") return read;
        const all = (
          Array.isArray(read.data) ? read.data : read.data === null ? [] : [read.data]
        ) as Record<string, unknown>[];
        const rows = all.filter((row) => Object.entries(filters).every(([k, v]) => row[k] === v));
        const selected = rows.slice(0, limit).map((row) =>
          Object.fromEntries(
            columns
              .split(",")
              .map((c) => c.trim().split("(")[0])
              .filter((c) => Object.hasOwn(row, c))
              .map((c) => [c, row[c]]),
          ),
        );
        return {
          data: single ? (selected[0] ?? null) : selected,
          error: read.error,
          ...(exact ? { count: rows.length } : {}),
        };
      }
      type Query = {
        select(value: string, options?: { count?: string }): Query;
        eq(key: string, value: unknown): Query;
        order(): Query;
        limit(value: number): Query;
        maybeSingle(): Promise<{ data: unknown; error: unknown }>;
        then(res: (v: unknown) => unknown): Promise<unknown>;
      };
      const q: Query = {
        select: (value: string, options?: { count?: string }) => {
          columns = value;
          exact = options?.count === "exact";
          return q;
        },
        eq: (key: string, value: unknown) => {
          filters[key] = value;
          return q;
        },
        order: () => q,
        limit: (value: number) => {
          limit = value;
          return q;
        },
        maybeSingle: async () => projected(true),
        then: (res: (v: unknown) => unknown) => Promise.resolve(projected(false)).then(res),
      };
      return q;
    },
  };
}

type RegressionOutput = {
  checks: { key: string; status: string; note?: string }[];
  next_action: string;
  qr_check_in: { status: string };
};
const run = async <I>(tool: { handler: (input: I, ctx: ToolContext) => unknown }, input: I) => {
  const response = (await tool.handler(input, ctx)) as { structuredContent: RegressionOutput };
  return response.structuredContent;
};

describe("admin_diagnose_product: no contradicting note", () => {
  beforeEach(() => vi.clearAllMocks());
  const product = (over: Record<string, unknown>) => ({
    id: "p1",
    title: "T",
    slug: "t",
    is_active: true,
    status: "published",
    price_cents: 1900,
    currency: "MYR",
    metadata: {},
    product_variants: [{ stock: 5 }],
    product_images: [{ id: "i" }],
    product_kind: "digital_download",
    ...over,
  });

  it("a live product has no 'not on storefront' note", async () => {
    mocks.supabaseServiceRole.mockReturnValue(db({ products: { data: product({}), error: null } }));
    const out = await run(diagnoseTool, { product_id: "00000000-0000-0000-0000-000000000001" });
    const check = out.checks.find((c) => c.key === "active_and_published");
    expect(check!.status).toBe("pass");
    expect(check!.note).toBeUndefined();
  });

  it("NEGATIVE CONTROL: a draft still warns it is not on the storefront", async () => {
    mocks.supabaseServiceRole.mockReturnValue(
      db({ products: { data: product({ status: "draft", is_active: false }), error: null } }),
    );
    const out = await run(diagnoseTool, { product_id: "00000000-0000-0000-0000-000000000001" });
    const check = out.checks.find((c) => c.key === "active_and_published");
    expect(check!.status).toBe("warn");
    expect(check!.note).toMatch(/not on storefront/);
  });
});

describe("get_session_brief: next action follows the clock", () => {
  beforeEach(() => vi.clearAllMocks());
  const DAY = 86_400_000;
  const session = (startOffsetMs: number, over: Record<string, unknown> = {}) => ({
    id: SESSION,
    title: "Futsal",
    venue_name: null,
    venue_address: null,
    city: null,
    lat: null,
    lng: null,
    sport_id: null,
    host_id: HOST,
    description: null,
    visibility: "public",
    min_skill: null,
    access: "public",
    joins_locked: false,
    start_at: new Date(Date.now() + startOffsetMs).toISOString(),
    end_at: new Date(Date.now() + startOffsetMs + 2 * 3_600_000).toISOString(),
    capacity: 16,
    fee_cents: 500,
    currency: "MYR",
    status: "scheduled",
    sports: { name: "Futsal" },
    ...over,
  });
  const brief = async (s: unknown, parts: unknown[]) => {
    mocks.supabaseForUser.mockReturnValue(
      db({
        sessions: { data: s, error: null },
        session_participants: { data: parts, error: null },
      }),
    );
    return run(briefTool, { session_id: SESSION });
  };
  const joined = [{ session_id: SESSION, user_id: ACTOR, status: "joined", attended_at: null }];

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
