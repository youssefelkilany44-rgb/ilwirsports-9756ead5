/**
 * getSessionDetail session_views telemetry:
 *  - the insert must NOT block the detail response (fire-and-forget);
 *  - repeated views by the same viewer/session inside the dedupe window do
 *    not insert a second row (analytics still gets one row per window).
 *
 * Runs the real handler with a stubbed Supabase client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const VIEWER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let viewInserts = 0;
let resolveViewInsert: (() => void) | null = null;

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: { get: () => "Bearer test-token" } }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/session-occupancy", () => ({
  readSessionOccupancy: async () => new Map([[SESSION_ID, 1]]),
}));
vi.mock("@/lib/venue-badge.server", () => ({
  attachVenueBadges: async (_s: unknown, rows: any[]) => rows,
}));

function builder(table: string) {
  const q: any = {
    select: () => q,
    eq: () => q,
    in: () => q,
    neq: () => q,
    ilike: () => q,
    update: () => q,
    insert: () => {
      if (table !== "session_views") return Promise.resolve({ error: null });
      viewInserts += 1;
      return new Promise((resolve) => {
        resolveViewInsert = () => resolve({ error: null });
      });
    },
    maybeSingle: async () => {
      if (table === "sessions") {
        return {
          data: {
            id: SESSION_ID,
            title: "Evening futsal",
            slug: "evening-futsal",
            host_id: HOST,
            status: "scheduled",
            capacity: 10,
          },
          error: null,
        };
      }
      if (table === "profiles") return { data: { id: HOST, display_name: "Host" }, error: null };
      return { data: null, error: null };
    },
    then: (resolve: any) =>
      Promise.resolve({ data: [], error: null }).then(resolve),
  };
  return q;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => builder(table),
    auth: {
      getUser: async () => ({ data: { user: { id: VIEWER } }, error: null }),
    },
  }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => builder(table) },
}));

import { __resetSessionViewDedupeForTests } from "@/lib/session-view-dedupe";

beforeEach(() => {
  process.env.SUPABASE_URL = "https://sb.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pk";
  viewInserts = 0;
  resolveViewInsert = null;
  __resetSessionViewDedupeForTests();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function detail() {
  const mod = await import("@/lib/sessions.functions");
  return (mod.getSessionDetail as any)({ data: { id: SESSION_ID } });
}

describe("getSessionDetail › session_views is fire-and-forget and deduplicated", () => {
  it("returns the session without waiting for the session_views insert", async () => {
    const result = await Promise.race([
      detail(),
      new Promise((resolve) => setTimeout(() => resolve("TIMED_OUT_WAITING_FOR_VIEW_INSERT"), 200)),
    ]);
    expect(result).not.toBe("TIMED_OUT_WAITING_FOR_VIEW_INSERT");
    expect((result as any).session).not.toBeNull();
    expect(viewInserts).toBe(1);
    resolveViewInsert?.();
  });

  it("does not insert again for the same viewer+session inside the window", async () => {
    await Promise.race([
      detail(),
      new Promise((resolve) => setTimeout(() => resolve("timeout"), 200)),
    ]);
    resolveViewInsert?.();
    await Promise.race([
      detail(),
      new Promise((resolve) => setTimeout(() => resolve("timeout"), 200)),
    ]);
    expect(viewInserts).toBe(1);
  });
});
