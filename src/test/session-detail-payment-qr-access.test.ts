/**
 * STD-01 — getSessionDetail serves the host's payment QR (bank/phone identity)
 * only to the host or a joined/waitlisted participant. Anonymous callers and
 * unrelated signed-in viewers receive payment_qr_url = null.
 *
 * Runs the real handler with a stubbed Supabase client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let authHeader = "";
let viewerId: string | null = null;
let participantRows: Array<{ user_id: string; status: string }> = [];
let adminReads = 0;
let callerSessionProjection = "";
let adminQrReadFails = false;
let participantsReadFails = false;

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const HOST = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const QR = "https://cdn.test/host-duitnow-qr.png";

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: { get: () => authHeader || null } }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/session-occupancy", () => ({
  readSessionOccupancy: async () => new Map([[SESSION_ID, 2]]),
}));
vi.mock("@/lib/venue-badge.server", () => ({
  attachVenueBadges: async (_s: unknown, rows: any[]) => rows,
}));

function builder(table: string, admin = false) {
  const q: any = {
    select: (columns: string) => {
      if (table === "sessions" && !admin) callerSessionProjection = columns;
      return q;
    },
    eq: () => q,
    in: () => q,
    insert: async () => ({ error: null }),
    maybeSingle: async () => {
      if (table === "sessions") {
        return {
          data: {
            id: SESSION_ID,
            title: "Evening futsal",
            slug: "evening-futsal",
            host_id: HOST,
            status: "open",
            ...(admin ? { payment_qr_url: QR } : {}),
            venue_name: "Court",
          },
          error: admin && adminQrReadFails ? { code: "QR_READ_FAILED" } : null,
        };
      }
      if (table === "profiles") return { data: { id: HOST, display_name: "Host" }, error: null };
      return { data: null, error: null };
    },
    then: (resolve: any) =>
      Promise.resolve(
        table === "session_participants"
          ? participantsReadFails
            ? { data: null, error: { code: "ROSTER_READ_FAILED", message: "roster unavailable" } }
            : { data: participantRows.map((p, i) => ({ id: `p${i}`, ...p })), error: null }
          : { data: [], error: null },
      ).then(resolve),
  };
  return q;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table: string) => builder(table),
    auth: {
      getUser: async () => ({ data: { user: viewerId ? { id: viewerId } : null }, error: null }),
    },
  }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      adminReads += 1;
      return builder(table, true);
    },
  },
}));

beforeEach(() => {
  process.env.SUPABASE_URL = "https://sb.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "pk";
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-key");
  authHeader = "";
  viewerId = null;
  participantRows = [];
  adminReads = 0;
  callerSessionProjection = "";
  adminQrReadFails = false;
  participantsReadFails = false;
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function detail() {
  const mod = await import("@/lib/sessions.functions");
  return (mod.getSessionDetail as any)({ data: { id: SESSION_ID } });
}

describe("getSessionDetail payment_qr_url access (STD-01)", () => {
  it("returns a recoverable detail error instead of a false empty roster when the participant read fails", async () => {
    authHeader = "Bearer x";
    viewerId = HOST;
    participantsReadFails = true;
    const r = await detail();
    expect(r).toMatchObject({ session: null, error: "QUERY_FAILED" });
    expect(adminReads).toBe(0);
  });

  it("anonymous caller gets null", async () => {
    const r = await detail();
    expect(r.session).not.toBeNull();
    expect(r.session.payment_qr_url).toBeNull();
    expect(callerSessionProjection).not.toContain("payment_qr_url");
    expect(adminReads).toBe(0);
  });

  it("signed-in outsider gets null", async () => {
    authHeader = "Bearer x";
    viewerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    participantRows = [{ user_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", status: "joined" }];
    expect((await detail()).session.payment_qr_url).toBeNull();
    expect(adminReads).toBe(0);
  });

  it("left/kicked participant gets null", async () => {
    authHeader = "Bearer x";
    viewerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    participantRows = [{ user_id: viewerId, status: "left" }];
    expect((await detail()).session.payment_qr_url).toBeNull();
    expect(adminReads).toBe(0);
  });

  it("host sees the QR", async () => {
    authHeader = "Bearer x";
    viewerId = HOST;
    expect((await detail()).session.payment_qr_url).toBe(QR);
    expect(adminReads).toBe(1);
  });

  it.each(["joined", "waitlist"])("%s participant sees the QR", async (status) => {
    authHeader = "Bearer x";
    viewerId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    participantRows = [{ user_id: viewerId, status }];
    expect((await detail()).session.payment_qr_url).toBe(QR);
    expect(adminReads).toBe(1);
  });

  it("fails closed when the authorized server-only QR read fails", async () => {
    authHeader = "Bearer x";
    viewerId = HOST;
    adminQrReadFails = true;
    expect((await detail()).session.payment_qr_url).toBeNull();
    expect(adminReads).toBe(1);
  });
});
