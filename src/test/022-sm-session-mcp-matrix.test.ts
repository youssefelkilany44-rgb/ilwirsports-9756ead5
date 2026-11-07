import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { buildIcs } from "@/lib/ics";
import createSession from "@/lib/mcp/tools/host-create-session";
import editSession from "@/lib/mcp/tools/host-edit-session";
import setJoinLock from "@/lib/mcp/tools/host-set-join-lock";
import messagePlayers from "@/lib/mcp/tools/host-message-players";
import removePlayer from "@/lib/mcp/tools/host-remove-player";
import decidePayment from "@/lib/mcp/tools/host-decide-payment";
import getCheckinCode from "@/lib/mcp/tools/host-get-checkin-code";
import cancelSession from "@/lib/mcp/tools/host-cancel-session";
import deleteSession from "@/lib/mcp/tools/host-delete-session";
import seatMyself from "@/lib/mcp/tools/host-seat-myself";
import getShareLinks from "@/lib/mcp/tools/host-get-share-links";
import setPaymentQr from "@/lib/mcp/tools/host-set-payment-qr";

const h = vi.hoisted(() => ({
  createSessionCore: vi.fn(),
  client: {} as Record<string, any>,
  tables: {} as Record<string, any[]>,
  updates: [] as Array<{ table: string; values: Record<string, unknown> }>,
  rpcCalls: [] as Array<{ name: string; args: Record<string, unknown> }>,
  authorization: "",
  notifications: [] as Array<Record<string, any>>,
  emails: [] as Array<Record<string, any>>,
  enqueueMany: vi.fn(),
  enqueueNotification: vi.fn(),
  notifyUsers: vi.fn(),
  autoEmail: vi.fn(),
  checkinCode: vi.fn(),
}));

vi.mock("@/lib/mcp/tools/_admin", () => ({
  errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
  jsonResult: (value: unknown) => ({ structuredContent: value }),
  supabaseForUser: () => h.client,
  supabaseServiceRole: () => h.client,
  requireAdmin: vi.fn(async () => ({ ok: false, code: "forbidden", error: "not an admin" })),
}));

vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: vi.fn(() => "stable-session-fingerprint"),
  issueConfirmToken: vi.fn(() => "session-confirm-token"),
  verifyConfirmToken: vi.fn(() => ({ ok: true })),
  redeemConfirmTokens: vi.fn(async () => ({ ok: true })),
}));

vi.mock("@/lib/sessions.functions", () => ({ createSessionCore: h.createSessionCore }));
vi.mock("@/lib/routes", () => ({
  APP_BRAND: "ILWIR SPORTS",
  APP_ORIGIN: "https://ilwirsports.app",
  brandedUrl: (path: string) => `https://ilwirsports.app${path}`,
  shareUrl: {
    session: (slug: string) => `https://ilwirsports.app/sessions/${slug}`,
    sessionById: (id: string) => `https://ilwirsports.app/sessions/${id}`,
    join: (slug: string) => `https://ilwirsports.app/join/${slug}`,
  },
}));
vi.mock("@/lib/attendance/presence", () => ({ getSessionCheckinCodeCore: h.checkinCode }));
vi.mock("@/lib/notify.server", () => ({
  enqueueMany: h.enqueueMany,
  enqueueNotification: h.enqueueNotification,
  notifyUsers: h.notifyUsers,
}));
vi.mock("@/lib/email/session-auto-email.server", () => ({ autoEmailSessionParticipants: h.autoEmail }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      validator: null as null | ((data: unknown) => unknown),
      inputValidator: (validator: (data: unknown) => unknown) => (builder.validator = validator, builder),
      middleware: () => builder,
      handler: (handler: (opts: any) => unknown) => {
        const run = async (opts: any) => handler({ ...opts, data: builder.validator ? builder.validator(opts?.data) : opts?.data });
        return Object.assign(run, { __handler: handler });
      },
    };
    return builder;
  },
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Navigate: () => null,
  Link: () => null,
  notFound: () => new Error("route not found"),
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => ({ headers: new Headers(h.authorization ? { authorization: h.authorization } : {}) }),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => h.client }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => h.client.from(table),
    rpc: (name: string, args: Record<string, unknown>) => h.client.rpc(name, args),
  },
}));
vi.mock("@/lib/venue-badge.server", () => ({
  attachVenueBadges: async (_client: unknown, sessions: Array<Record<string, unknown>>) =>
    sessions.map((session) => ({ ...session, venue_badge: null, venue_social: null })),
}));

const HOST = "00000000-0000-4000-8000-000000000030";
const SPORT = "00000000-0000-4000-8000-000000000031";
const SESSION = "00000000-0000-4000-8000-000000000032";
const QR_URL = "https://ilwirsports.app/storage/v1/object/sign/manual-payments/host/duitnow.png?token=qa";
const ctx = { isAuthenticated: () => true, getUserId: () => HOST, getToken: () => "test-token" } as unknown as ToolContext;

function rowMatches(row: Record<string, any>, filters: Array<[string, string, any]>) {
  return filters.every(([operator, column, value]) => {
    if (operator === "eq") return row[column] === value;
    if (operator === "neq") return row[column] !== value;
    if (operator === "in") return value.includes(row[column]);
    if (operator === "gte") return row[column] >= value;
    if (operator === "gt") return row[column] > value;
    if (operator === "lte") return row[column] <= value;
    if (operator === "lt") return row[column] < value;
    if (operator === "not") return value[0] === "is" && row[column] !== value[1];
    if (operator === "ilike") return String(row[column] ?? "").toLowerCase().includes(String(value).replace(/%/g, "").toLowerCase());
    return true;
  });
}

function statefulClient() {
  return {
    from: (table: string) => {
      const filters: Array<[string, string, any]> = [];
      let operation: "read" | "insert" | "update" | "delete" = "read";
      let payload: any;
      let countOnly = false;
      let limit: number | null = null;
      const rows = () => h.tables[table] ?? (h.tables[table] = []);
      const query: any = {
        select: (_columns?: string, options?: { count?: string; head?: boolean }) => {
          countOnly = options?.count === "exact" && options?.head === true;
          return query;
        },
        eq: (column: string, value: unknown) => (filters.push(["eq", column, value]), query),
        neq: (column: string, value: unknown) => (filters.push(["neq", column, value]), query),
        in: (column: string, value: unknown[]) => (filters.push(["in", column, value]), query),
        gte: (column: string, value: unknown) => (filters.push(["gte", column, value]), query),
        gt: (column: string, value: unknown) => (filters.push(["gt", column, value]), query),
        lte: (column: string, value: unknown) => (filters.push(["lte", column, value]), query),
        lt: (column: string, value: unknown) => (filters.push(["lt", column, value]), query),
        ilike: (column: string, value: unknown) => (filters.push(["ilike", column, value]), query),
        not: (column: string, operator: string, value: unknown) => (filters.push(["not", column, [operator, value]]), query),
        order: () => query,
        limit: (size: number) => (limit = size, query),
        insert: (value: any) => (operation = "insert", payload = value, query),
        update: (value: any) => (operation = "update", payload = value, query),
        delete: () => (operation = "delete", query),
        maybeSingle: async () => {
          const result = execute();
          const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data;
          return { ...result, data };
        },
        single: async () => {
          const result = execute();
          const data = Array.isArray(result.data) ? (result.data[0] ?? null) : result.data;
          return { ...result, data };
        },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(execute()).then(resolve, reject),
      };
      function execute() {
        let matched = rows().filter((row) => rowMatches(row, filters));
        if (limit !== null) matched = matched.slice(0, limit);
        if (operation === "insert") {
          const inserted = (Array.isArray(payload) ? payload : [payload]).map((row: any, index: number) => ({
            id: row.id ?? `${table}-${rows().length + index + 1}`,
            ...row,
          }));
          rows().push(...inserted);
          return { data: inserted, error: null, count: inserted.length };
        }
        if (operation === "update") {
          h.updates.push({ table, values: payload });
          for (const row of matched) Object.assign(row, payload);
          return { data: matched, error: null, count: matched.length };
        }
        if (operation === "delete") {
          h.tables[table] = rows().filter((row) => !matched.includes(row));
          return { data: matched, error: null, count: matched.length };
        }
        return countOnly
          ? { data: null, error: null, count: matched.length }
          : { data: matched, error: null, count: matched.length };
      }
      return query;
    },
    auth: { getUser: async () => ({ data: { user: { id: HOST } }, error: null }) },
    rpc: async (name: string, args: Record<string, any>) => {
      h.rpcCalls.push({ name, args });
      if (name === "join_session") {
        const existing = (h.tables.session_participants ?? []).find((row) => row.session_id === args._session_id && row.user_id === HOST);
        if (existing) return { data: existing.status, error: null };
        h.tables.session_participants.push({ id: "host-seat", session_id: args._session_id, user_id: HOST, status: "joined" });
        return { data: "joined", error: null };
      }
      if (name === "set_session_include_host") {
        h.tables.sessions[0].include_host = args.p_include_host;
        return { data: [{ changed: true, seated: true }], error: null };
      }
      if (name === "release_session_participant_and_promote_waitlist") {
        const participant = (h.tables.session_participants ?? []).find(
          (row) => row.session_id === args.p_session_id && row.user_id === args.p_user_id,
        );
        if (!participant || participant.status !== "joined") {
          return { data: { updated: false, status: participant?.status ?? null, promoted_user_id: null }, error: null };
        }
        participant.status = "kicked";
        return {
          data: { updated: true, previous_status: "joined", status: "kicked", promoted_user_id: null },
          error: null,
        };
      }
      if (name === "get_session_occupancy") {
        return {
          data: (args._session_ids as string[]).map((sessionId) => ({
            session_id: sessionId,
            joined_count: (h.tables.session_participants ?? []).filter(
              (row) => row.session_id === sessionId && row.status === "joined",
            ).length,
          })),
          error: null,
        };
      }
      return { data: null, error: null };
    },
  };
}

function sessionRow(overrides: Record<string, unknown> = {}) {
  const start = new Date(Date.now() + 3 * 86_400_000).toISOString();
  return {
    id: SESSION,
    host_id: HOST,
    title: "Friday Futsal",
    updated_at: new Date().toISOString(),
    sport_id: SPORT,
    venue_id: null,
    start_at: start,
    end_at: new Date(Date.parse(start) + 60 * 60_000).toISOString(),
    capacity: 12,
    fee_cents: 0,
    currency: "MYR",
    venue_name: "ILWIR QA Court",
    venue_address: "Kuala Lumpur",
    lat: 3.139,
    lng: 101.6869,
    sports: { name: "Futsal", slug: "futsal" },
    venues: { city: "Kuala Lumpur" },
    description: "QA session for handler propagation.",
    joins_locked: false,
    status: "scheduled",
    slug: "friday-futsal-qa",
    visibility: "public",
    include_host: true,
    payment_qr_url: null,
    payment_qr_verified: false,
    ...overrides,
  };
}

function completePaidAnswers() {
  const start = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const end = new Date(Date.parse(start) + 60 * 60_000).toISOString();
  return {
    title: "Friday Futsal",
    sport: "Futsal",
    start_at: start,
    end_at: end,
    venue_name: "ILWIR QA Court",
    venue_address: "Kuala Lumpur",
    venue_confirmed: true,
    venue_type: "indoor" as const,
    lat: 3.139,
    lng: 101.6869,
    capacity: 12,
    host_plays: true,
    host_team_index: 0,
    host_slot_key: "GK",
    lineup: false,
    fee_mode: "fixed" as const,
    fee_myr: 15,
    payment_qr_url: QR_URL,
    play_format: "5v5",
    game_template: "casual" as const,
    gender: "mixed" as const,
    min_skill: "any" as const,
    visibility: "public" as const,
    confirm_token: "session-confirm-token",
  };
}

beforeEach(() => {
  h.tables = {
    sports: [{ id: SPORT, slug: "futsal", name: "Futsal" }],
    sessions: [sessionRow()],
    session_participants: [
      { id: "host-participant", session_id: SESSION, user_id: HOST, status: "joined", joined_at: "2026-10-01T00:00:00.000Z" },
      { id: "player-participant", session_id: SESSION, user_id: "00000000-0000-4000-8000-000000000040", status: "joined", joined_at: "2026-10-01T00:01:00.000Z" },
    ],
    profiles: [
      { id: HOST, display_name: "Host", username: "host" },
      { id: "00000000-0000-4000-8000-000000000040", display_name: "Player", username: "player" },
    ],
    session_change_log: [],
    session_chat_messages: [],
    store_audit_log: [],
    participant_payments: [],
    payment_refund_events: [],
    payment_audit_logs: [],
    payment_messages: [],
    attendance_audit_log: [],
    session_slug_aliases: [],
  };
  h.client = statefulClient();
  h.updates = [];
  h.rpcCalls = [];
  h.authorization = "Bearer qa-session-projection";
  h.notifications = [];
  h.emails = [];
  h.enqueueMany.mockReset().mockImplementation(async (userIds: string[], payload: Record<string, any>) => {
    h.notifications.push({ userIds, ...payload });
  });
  h.enqueueNotification.mockReset().mockImplementation(async (payload: Record<string, any>) => {
    h.notifications.push(payload);
  });
  h.notifyUsers.mockReset().mockImplementation(async (payload: Record<string, any>) => {
    h.notifications.push(payload);
  });
  h.autoEmail.mockReset().mockImplementation(async (payload: Record<string, any>) => {
    h.emails.push(payload);
  });
  h.checkinCode.mockReset().mockResolvedValue({ code: "AB12CD", step_ends_at: "2026-10-22T12:00:00.000Z" });
  h.createSessionCore.mockReset().mockResolvedValue({
    id: SESSION,
    title: "Friday Futsal",
    slug: "friday-futsal-qa",
    payment_qr_url: QR_URL,
    payment_qr_verified: true,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("022 T162 session MCP contract matrix", () => {
  it("refuses to report a paid session created when the database read-back lost its verified QR", async () => {
    h.createSessionCore.mockResolvedValueOnce({
      id: SESSION,
      title: "Friday Futsal",
      slug: "friday-futsal-qa",
      payment_qr_url: null,
      payment_qr_verified: false,
    });

    const result = await createSession.handler(completePaidAnswers() as never, ctx);

    expect((result as any).isError).toBe(true);
    expect((result as any).structuredContent.error.code).toBe("payment_qr_readback_failed");
    expect((result as any).structuredContent.error.message).toMatch(/saved.*QR|QR.*saved/i);
  });

  it("returns share and host check-in links only after the persisted paid QR is verified", async () => {
    const result = await createSession.handler(completePaidAnswers() as never, ctx);

    expect((result as any).structuredContent.status).toBe("created");
    expect((result as any).structuredContent.host_on_roster).toBe(true);
    expect((result as any).structuredContent.share_link).toBe("https://ilwirsports.app/join/friday-futsal-qa");
    expect((result as any).structuredContent.host_checkin_link).toBe(`https://ilwirsports.app/sessions/${SESSION}/scan`);
    expect(h.createSessionCore).toHaveBeenCalledWith(expect.anything(), HOST, expect.objectContaining({
      fee_cents: 1500,
      payment_qr_url: QR_URL,
      payment_qr_verified: true,
      include_host: true,
    }));
  });

  it("edits the live session row, history, chat, notifications, and email recipients", async () => {
    const nextStart = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const nextEnd = new Date(Date.parse(nextStart) + 60 * 60_000).toISOString();
    const result = await editSession.handler({
      session_id: SESSION,
      patch: { start_at: nextStart, end_at: nextEnd, venue_name: "ILWIR North Court" },
      dry_run: false,
    } as never, ctx);

    expect((result as any).structuredContent.session_id).toBe(SESSION);
    expect(h.tables.sessions[0]).toMatchObject({ start_at: nextStart, end_at: nextEnd, venue_name: "ILWIR North Court" });
    expect(h.tables.session_change_log.map((row) => row.field)).toEqual(expect.arrayContaining(["start_at", "end_at", "venue_name"]));
    expect(h.tables.session_chat_messages[0].body).toContain("SESSION UPDATED");
    expect(h.notifications).toHaveLength(1);
    expect(h.notifications[0].userIds).toContain("00000000-0000-4000-8000-000000000040");
    expect(h.notifications[0].body).toMatch(/rescheduled|Oct/i);
    expect(h.emails.map((email) => email.templateName)).toEqual(expect.arrayContaining(["session-rescheduled", "venue-update"]));
    const venueUpdateEmail = h.emails.find((email) => email.templateName === "venue-update");
    const rescheduledEmail = h.emails.find((email) => email.templateName === "session-rescheduled");
    expect(venueUpdateEmail).toBeDefined();
    expect(rescheduledEmail).toBeDefined();
    expect(venueUpdateEmail?.body).toContain("ILWIR North Court");
    expect(rescheduledEmail?.body).toContain("Tap through");
  });

  it("projects a host edit through session detail, discovery/map, share preview, ICS, SEO, and recap reads", async () => {
    vi.stubEnv("SUPABASE_URL", "https://qa.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "qa-publishable-key");
    const nextStart = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const nextEnd = new Date(Date.parse(nextStart) + 90 * 60_000).toISOString();
    const nextTitle = "Friday North Futsal";
    const nextVenue = "ILWIR North Court";
    const result = await editSession.handler({
      session_id: SESSION,
      patch: {
        title: nextTitle,
        start_at: nextStart,
        end_at: nextEnd,
        venue_name: nextVenue,
        venue_address: "12 Court Road, Kuala Lumpur",
      },
      dry_run: false,
    } as never, ctx);
    expect((result as any).structuredContent.changed).toBe(5);
    expect(h.tables.sessions[0]).toMatchObject({
      title: nextTitle,
      start_at: nextStart,
      end_at: nextEnd,
      venue_name: nextVenue,
      venue_address: "12 Court Road, Kuala Lumpur",
    });

    const actualSessions = await vi.importActual<typeof import("@/lib/sessions.functions")>("@/lib/sessions.functions");
    const discovery = await actualSessions.listNearbySessions({
      data: { lat: 3.139, lng: 101.6869, radius_km: 25, ignore_radius: false, sport_id: SPORT, fee: "any", when: "any", limit: 30, cursor: null },
    } as never);
    expect((discovery as any).items).toContainEqual(expect.objectContaining({
      id: SESSION,
      title: nextTitle,
      start_at: nextStart,
      venue_name: nextVenue,
      lat: 3.139,
      lng: 101.6869,
      joined_count: 2,
    }));

    const detail = await actualSessions.getSessionDetail({ data: { id: SESSION } } as never);
    expect((detail as any).session).toMatchObject({
      id: SESSION,
      title: nextTitle,
      start_at: nextStart,
      end_at: nextEnd,
      venue_name: nextVenue,
      venue_address: "12 Court Road, Kuala Lumpur",
    });

    const previewRoute = (await import("@/routes/session.$slug")).Route as any;
    const loaderData = await previewRoute.options.loader({ params: { slug: "friday-futsal-qa" } });
    expect(loaderData.preview).toMatchObject({ title: nextTitle, startAt: nextStart, venueName: nextVenue });
    const head = previewRoute.options.head({ params: { slug: "friday-futsal-qa" }, loaderData });
    expect(head.meta.find((entry: any) => entry.name === "robots").content).toBe("index,follow");
    expect(head.links).toContainEqual(expect.objectContaining({ href: expect.stringContaining("friday-futsal-qa") }));
    const eventJsonLd = JSON.parse(head.scripts[0].children);
    expect(eventJsonLd).toMatchObject({ name: nextTitle, startDate: nextStart, location: { name: nextVenue } });

    const sitemapRoute = (await import("@/routes/sitemap-sessions[.]xml")).Route as any;
    const sitemap = await sitemapRoute.options.server.handlers.GET();
    expect(await sitemap.text()).toContain("/session/friday-futsal-qa");

    const ics = buildIcs({
      uid: (detail as any).session.id,
      title: (detail as any).session.title,
      start: new Date((detail as any).session.start_at),
      end: new Date((detail as any).session.end_at),
      location: `${(detail as any).session.venue_name}, ${(detail as any).session.venue_address}`,
      url: "https://ilwirsports.app/session/friday-futsal-qa",
      tzid: "Asia/Kuala_Lumpur",
    });
    expect(ics).toContain(`SUMMARY:${nextTitle}`);
    expect(ics).toContain(`LOCATION:${nextVenue}\\, 12 Court Road\\, Kuala Lumpur`);
    expect(ics).toContain(`DTSTART:${new Date(nextStart).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`);

    // The recap route reads this same getSessionDetail projection for its title/session data.
    expect((detail as any).session.title).toBe(nextTitle);
  });

  it("accepts visibility as a host-edit patch field", () => {
    const inputShape = (editSession as unknown as { inputSchema: Record<string, z.ZodTypeAny> }).inputSchema;
    const parsed = z.object(inputShape).safeParse({
      session_id: SESSION,
      patch: { visibility: "private" },
      dry_run: false,
    });

    expect(parsed.success).toBe(true);
  });

  it("persists a host visibility edit through the session patch projection", async () => {
    const result = await editSession.handler({
      session_id: SESSION,
      patch: { visibility: "private" },
      dry_run: false,
    } as never, ctx);

    expect(h.tables.sessions[0].visibility).toBe("private");
    expect((result as any).structuredContent.changed).toBe(1);
  });

  it("locks and reopens joins through the shared session row with history and player notices", async () => {
    const locked = await setJoinLock.handler({ session_id: SESSION, locked: true, dry_run: false } as never, ctx);
    expect((locked as any).structuredContent.locked).toBe(true);
    expect(h.tables.sessions[0].joins_locked).toBe(true);
    expect(h.tables.session_change_log.at(-1)).toMatchObject({ field: "joins_locked", new_value: "true" });
    expect(h.tables.session_chat_messages.at(-1).body).toContain("SQUAD LOCKED");
    expect(h.notifications.at(-1)!.type).toBe("session_locked");

    const reopened = await setJoinLock.handler({ session_id: SESSION, locked: false, dry_run: false } as never, ctx);
    expect((reopened as any).structuredContent.locked).toBe(false);
    expect(h.tables.sessions[0].joins_locked).toBe(false);
    expect(h.notifications.at(-1)!.type).toBe("session_reopened");
  });

  it("posts a host note to history, session chat, and joined-player notices with a retry key", async () => {
    const input = { session_id: SESSION, message: "Kickoff remains at 8 pm.", client_request_id: "00000000-0000-4000-8000-000000000099", dry_run: false };
    const first = await messagePlayers.handler(input as never, ctx);
    const retry = await messagePlayers.handler(input as never, ctx);

    expect((first as any).structuredContent.idempotent).toBe(false);
    expect((retry as any).structuredContent.idempotent).toBe(true);
    expect(h.tables.session_change_log.filter((row) => row.client_request_id === input.client_request_id)).toHaveLength(1);
    expect(h.tables.session_chat_messages.filter((row) => row.body === input.message)).toHaveLength(1);
    expect(h.notifications).toHaveLength(1);
  });

  it("asks before removing an approved payer, then records the refund obligation without moving money", async () => {
    h.tables.sessions[0].fee_cents = 1500;
    h.tables.participant_payments.push({
      id: "payment-1",
      session_id: SESSION,
      user_id: "00000000-0000-4000-8000-000000000040",
      status: "approved",
      amount_cents: 1500,
    });
    const input = {
      session_id: SESSION,
      user_id: "00000000-0000-4000-8000-000000000040",
      reason: "Host approved removal",
    };

    const preview = await removePlayer.handler(input as never, ctx);
    expect((preview as any).structuredContent.confirmation_required).toBe(true);
    expect((preview as any).structuredContent.would_remove.refund_owed).toBeNull();
    expect(h.tables.session_participants[1].status).toBe("joined");
    expect(h.tables.payment_refund_events).toHaveLength(0);

    const removed = await removePlayer.handler({ ...input, refund_owed: true, confirm: true } as never, ctx);
    expect((removed as any).structuredContent.removed).toBe(true);
    expect((removed as any).structuredContent.refund).toMatchObject({ recorded: true, money_moved: false });
    expect(h.tables.session_participants[1].status).toBe("kicked");
    expect(h.tables.participant_payments[0].status).toBe("refund_requested");
    expect(h.tables.payment_refund_events).toHaveLength(1);
    expect(h.tables.attendance_audit_log.map((row) => row.action)).toContain("manual_refund_issued");
    expect(h.notifications.at(-1)!.type).toBe("session_removed");
  });

  it("payment approval confirms the participant and records history, message, and notice", async () => {
    h.tables.participant_payments.push({
      id: "payment-2",
      session_id: SESSION,
      user_id: "00000000-0000-4000-8000-000000000040",
      status: "pending",
    });

    const result = await decidePayment.handler({ payment_id: "payment-2", decision: "approved", dry_run: false } as never, ctx);

    expect((result as any).structuredContent.status).toBe("approved");
    expect(h.tables.participant_payments[0].status).toBe("approved");
    expect(h.tables.session_participants[1]).toMatchObject({ confirmed_at: expect.any(String), last_payment_id: "payment-2" });
    expect(h.tables.payment_audit_logs[0]).toMatchObject({ action: "approved", new_status: "approved" });
    expect(h.tables.payment_messages[0].body).toContain("verified");
    expect(h.notifications.at(-1)!.dedupeKey).toBe("participant_payment:payment-2:approved");
  });

  it("returns the rotating check-in credential without claiming it verifies attendance", async () => {
    const result = await getCheckinCode.handler({ session_id: SESSION } as never, ctx);

    expect((result as any).structuredContent).toMatchObject({
      code: "AB12CD",
      rotates_every_seconds: 15,
      host_scan_page_url: `https://ilwirsports.app/sessions/${SESSION}/scan`,
    });
    expect((result as any).structuredContent.note).toMatch(/does not by itself verify attendance/i);
    expect(h.tables.attendance_audit_log).toHaveLength(0);
  });

  it("scrubs raw check-in RPC error details when host_get_checkin_code fails", async () => {
    h.checkinCode.mockRejectedValueOnce(new Error("permission denied for function get_session_checkin_code; secret_detail"));
    const result = await getCheckinCode.handler({ session_id: SESSION } as never, ctx);

    expect((result as any).isError).toBe(true);
    expect((result as any).structuredContent.error.code).toBe("checkin_code_failed");
    expect((result as any).structuredContent.error.message).toBe("Could not get the check-in code.");
    expect((result as any).structuredContent.error.message).not.toContain("secret_detail");
  });

  it("cancels and freezes a paid session, records approved payments owed, and alerts participants", async () => {
    h.tables.sessions[0].fee_cents = 1500;
    h.tables.participant_payments.push({ id: "payment-3", session_id: SESSION, status: "approved", amount_cents: 1500 });

    const result = await cancelSession.handler({ session_id: SESSION, reason: "weather", confirm: true, dry_run: false } as never, ctx);

    expect((result as any).structuredContent.cancelled).toBe(true);
    expect(h.tables.sessions[0]).toMatchObject({ status: "cancelled", chat_read_only: true });
    expect(h.tables.payment_refund_events).toHaveLength(1);
    expect(h.tables.payment_refund_events[0]).toMatchObject({ payment_id: "payment-3", action: "session_cancelled_refund" });
    expect(h.tables.session_chat_messages[0].body).toContain("SESSION CANCELLED");
    expect(h.notifications.at(-1)!.type).toBe("session_cancelled");
    expect(h.emails.at(-1)!.templateName).toBe("session-cancelled");
  });

  it("seats the host through the join RPC and exposes only a public join URL", async () => {
    h.tables.session_participants = [];
    const seated = await seatMyself.handler({ session_id: SESSION } as never, ctx);
    expect((seated as any).structuredContent.status).toBe("joined");
    expect(h.tables.session_participants).toContainEqual(expect.objectContaining({ user_id: HOST, status: "joined" }));
    expect(h.tables.sessions[0].include_host).toBe(true);
    expect(h.rpcCalls.map((call) => call.name)).toEqual(["join_session", "set_session_include_host"]);
    expect(h.rpcCalls[1].args).toMatchObject({ p_session_id: SESSION, p_include_host: true, p_actor_id: HOST });
    expect(h.updates.some((write) => write.table === "sessions" && "include_host" in write.values)).toBe(false);

    const publicLink = await getShareLinks.handler({ session_id: SESSION } as never, ctx);
    expect((publicLink as any).structuredContent.join_url).toBe("https://ilwirsports.app/join/friday-futsal-qa");
    h.tables.sessions[0].visibility = "private";
    const privateLink = await getShareLinks.handler({ session_id: SESSION } as never, ctx);
    expect((privateLink as any).structuredContent.join_url).toBeNull();
    expect((privateLink as any).structuredContent.session_url).toBe("https://ilwirsports.app/sessions/friday-futsal-qa");
  });

  it("keeps deletion behind the never-used rule and audits the snapshot before deleting", async () => {
    const refused = await deleteSession.handler({ session_id: SESSION, confirm: true, dry_run: false } as never, ctx);
    expect((refused as any).isError).toBe(true);
    expect((refused as any).structuredContent.error.code).toBe("has_history");
    expect(h.tables.sessions).toHaveLength(1);

    h.tables.session_participants = [h.tables.session_participants[0]];
    const removed = await deleteSession.handler({ session_id: SESSION, confirm: true, dry_run: false } as never, ctx);
    expect((removed as any).structuredContent.deleted).toBe(true);
    expect(h.tables.sessions).toHaveLength(0);
    expect(h.tables.store_audit_log.at(-1).after.snapshot).toMatchObject({ title: "Friday Futsal", host_id: HOST });
  });

  it("stores a verified private payment QR with the fee and change history", async () => {
    const result = await setPaymentQr.handler({ session_id: SESSION, fee_myr: 15, payment_qr_url: QR_URL, dry_run: false } as never, ctx);
    expect((result as any).structuredContent).toMatchObject({ fee_cents: 1500, payment_qr: true });
    expect(h.tables.sessions[0]).toMatchObject({ fee_cents: 1500, payment_qr_url: QR_URL, payment_qr_verified: true });
    expect(h.tables.session_change_log[0].field).toBe("payment");
  });
});
