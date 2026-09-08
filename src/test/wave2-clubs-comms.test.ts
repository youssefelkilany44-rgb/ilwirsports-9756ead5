import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Wave 2 clubs/comms convergence — server-boundary regression tests.
 *
 *  - club chat report: cross-club isolation (a member of club A cannot file
 *    moderation reports against club B's private conversation) + deleted
 *    messages are not reportable.
 *  - club chat mute: no self-mute, owner cannot be muted (by owner_id or by
 *    owner member-role), target must be a club member.
 *  - admin broadcast create: `everyone:true` without `confirmMassSend:true`
 *    is rejected before any authoritative row exists; explicit audiences
 *    still pass without the flag.
 *
 * Database/provider doubles only — no live Supabase, no FCM, no email.
 */

const CLUB = "11111111-1111-4111-8111-111111111111";
const OTHER_CLUB = "22222222-2222-4222-8222-222222222222";
const CHANNEL = "33333333-3333-4333-8333-333333333333";
const OTHER_CHANNEL = "44444444-4444-4444-8444-444444444444";
const MESSAGE = "55555555-5555-4555-8555-555555555555";
const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ADMIN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEMBER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OUTSIDER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

type Cfg = {
  clubOwnerId: string | null;
  actorRole: string | null;
  targetRole: string | null; // null = target holds no membership row
  message: { sender_id: string; channel_id: string; deleted_at: string | null } | null;
  messageChannel: { club_id: string } | null;
  platformAdmin: boolean;
  profiles: string[];
  campaignId: string;
  queryLog: Array<{ table: string; operation: string; filters: Record<string, unknown> }>;
};

let cfg: Cfg;

function freshCfg(): Cfg {
  return {
    clubOwnerId: OWNER,
    actorRole: "admin",
    targetRole: "member",
    message: { sender_id: MEMBER, channel_id: CHANNEL, deleted_at: null },
    messageChannel: { club_id: CLUB },
    platformAdmin: true,
    profiles: [OUTSIDER, MEMBER],
    campaignId: "99999999-9999-4999-8999-999999999999",
    queryLog: [],
  };
}

function createQuery(table: string, source: "admin" | "context"): Record<string, any> {
  const q: Record<string, any> = {
    table,
    source,
    operation: "select",
    filters: {} as Record<string, unknown>,
    payload: undefined as unknown,
    select() { return q; },
    eq(field: string, value: unknown) { q.filters[field] = value; return q; },
    in(field: string, value: unknown[]) { q.filters[field] = value; return q; },
    is(field: string, value: unknown) { q.filters[field] = value; return q; },
    gte(field: string, value: unknown) { q.filters[field] = value; return q; },
    lt(field: string, value: unknown) { q.filters[field] = value; return q; },
    like(field: string, value: unknown) { q.filters[field] = value; return q; },
    order() { return q; },
    limit() { return q; },
    insert(payload: unknown) { q.operation = "insert"; q.payload = payload; return q; },
    update(payload: unknown) { q.operation = "update"; q.payload = payload; return q; },
    delete() { q.operation = "delete"; return q; },
    upsert(payload: unknown) { q.operation = "upsert"; q.payload = payload; return q; },
    maybeSingle: async () => resolveQuery(q),
    single: async () => resolveQuery(q),
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(resolveQuery(q)).then(resolve, reject),
  };
  cfg.queryLog.push({ table, operation: "", filters: q.filters });
  return q;
}

function resolveQuery(q: Record<string, any>): unknown {
  const entry = cfg.queryLog[cfg.queryLog.length - 1];
  if (entry) entry.operation = q.operation;
  const f = q.filters as Record<string, unknown>;
  switch (q.table) {
    case "clubs":
      return { data: cfg.clubOwnerId ? { owner_id: cfg.clubOwnerId } : null, error: null };
    case "club_members": {
      const uid = f.user_id as string | undefined;
      if (uid === ADMIN) return { data: cfg.actorRole ? { role: cfg.actorRole } : null, error: null };
      return { data: cfg.targetRole ? { role: cfg.targetRole } : null, error: null };
    }
    case "club_chat_messages":
      return { data: cfg.message, error: null };
    case "club_chat_channels":
      return { data: cfg.messageChannel, error: null };
    case "club_chat_reports":
    case "club_member_mutes":
    case "club_chat_moderation_logs":
      return { data: null, error: null };
    case "user_roles":
      if (q.source === "context") {
        return { data: cfg.platformAdmin ? [{ role: "admin" }] : [], error: null };
      }
      return { data: [], error: null };
    case "profiles":
      return { data: cfg.profiles.map((id) => ({ id })), error: null };
    case "notification_campaigns":
      return { data: { id: cfg.campaignId }, error: null };
    default:
      return { data: null, error: null };
  }
}

function contextDb() {
  return { from: (table: string) => createQuery(table, "context") };
}

function invoke(serverFn: any, data: unknown, context: Record<string, unknown>) {
  return serverFn.__handler({ data, context, method: "POST", serverFnMeta: {} });
}

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: any = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => {
        const fn: any = async (options?: { data?: unknown }) =>
          (handler as Function)({ data: options?.data ?? {}, context: {} });
        fn.__handler = handler;
        return fn;
      },
    };
    return builder;
  },
}));

vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => createQuery(table, "admin") },
}));

let chatFns: typeof import("@/lib/club-chat.functions");
let broadcastsFns: typeof import("@/lib/broadcasts.functions");

beforeAll(async () => {
  [chatFns, broadcastsFns] = await Promise.all([
    import("@/lib/club-chat.functions"),
    import("@/lib/broadcasts.functions"),
  ]);
});

beforeEach(() => {
  cfg = freshCfg();
});

describe("wave2 report isolation — message must live in the reported club", () => {
  const report = { clubId: CLUB, messageId: MESSAGE, reason: "spam" };
  const ctx = () => ({ userId: MEMBER, supabase: contextDb() });

  it("accepts a report for a same-club message", async () => {
    await expect(invoke(chatFns.reportClubChatMessage, report, ctx())).resolves.toEqual({
      success: true,
    });
    expect(
      cfg.queryLog.some((e) => e.table === "club_chat_reports" && e.operation === "insert"),
    ).toBe(true);
  });

  it("rejects a report for a message living in another club and writes nothing", async () => {
    cfg.messageChannel = { club_id: OTHER_CLUB };
    await expect(invoke(chatFns.reportClubChatMessage, report, ctx())).rejects.toThrow(
      "does not belong to this club",
    );
    expect(
      cfg.queryLog.some((e) => e.table === "club_chat_reports" && e.operation === "insert"),
    ).toBe(false);
  });

  it("rejects a report for an already-removed message", async () => {
    cfg.message = { sender_id: MEMBER, channel_id: CHANNEL, deleted_at: "2026-09-08T05:00:00Z" };
    await expect(invoke(chatFns.reportClubChatMessage, report, ctx())).rejects.toThrow(
      "already been removed",
    );
    expect(
      cfg.queryLog.some((e) => e.table === "club_chat_reports" && e.operation === "insert"),
    ).toBe(false);
  });

  it("rejects a report for an unknown message id", async () => {
    cfg.message = null;
    await expect(invoke(chatFns.reportClubChatMessage, report, ctx())).rejects.toThrow(
      "Message not found",
    );
  });
});

describe("wave2 mute guards — authority cannot be inverted", () => {
  const muteBase = { clubId: CLUB, targetUserId: MEMBER, durationMinutes: 60, reason: "spam" };
  const ctx = () => ({ userId: ADMIN, supabase: contextDb() });

  it("allows an admin to mute a member", async () => {
    await expect(invoke(chatFns.muteClubMember, muteBase, ctx())).resolves.toMatchObject({
      success: true,
    });
  });

  it("refuses self-mute without touching the mute table", async () => {
    await expect(
      invoke(chatFns.muteClubMember, { ...muteBase, targetUserId: ADMIN }, ctx()),
    ).rejects.toThrow("cannot mute yourself");
    expect(
      cfg.queryLog.some((e) => e.table === "club_member_mutes" && e.operation === "upsert"),
    ).toBe(false);
  });

  it("refuses to mute the club owner by owner_id", async () => {
    cfg.clubOwnerId = OWNER;
    cfg.targetRole = "member";
    await expect(
      invoke(chatFns.muteClubMember, { ...muteBase, targetUserId: OWNER }, ctx()),
    ).rejects.toThrow("owner cannot be muted");
    expect(
      cfg.queryLog.some((e) => e.table === "club_member_mutes" && e.operation === "upsert"),
    ).toBe(false);
  });

  it("refuses to mute an owner-role membership row", async () => {
    cfg.clubOwnerId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    cfg.targetRole = "owner";
    await expect(invoke(chatFns.muteClubMember, muteBase, ctx())).rejects.toThrow(
      "owner cannot be muted",
    );
  });

  it("refuses to mute a user with no membership in the club", async () => {
    cfg.targetRole = null;
    await expect(
      invoke(chatFns.muteClubMember, { ...muteBase, targetUserId: OUTSIDER }, ctx()),
    ).rejects.toThrow("not a member of this club");
    expect(
      cfg.queryLog.some((e) => e.table === "club_member_mutes" && e.operation === "upsert"),
    ).toBe(false);
  });
});

describe("wave2 mass-send confirm — everyone needs an explicit confirm", () => {
  const ctx = () => ({ userId: ADMIN, supabase: contextDb() });
  const base = { title: "Friday finals", body: "Be there", audience: { everyone: true as const } };

  it("rejects an everyone broadcast without confirmMassSend before any row exists", async () => {
    await expect(invoke(broadcastsFns.createBroadcast, base, ctx())).rejects.toThrow(
      /confirm the mass send/i,
    );
    expect(
      cfg.queryLog.some(
        (e) => e.table === "notification_campaigns" && e.operation === "insert",
      ),
    ).toBe(false);
  });

  it("accepts an everyone broadcast with confirmMassSend", async () => {
    await expect(
      invoke(broadcastsFns.createBroadcast, { ...base, confirmMassSend: true }, ctx()),
    ).resolves.toMatchObject({ id: cfg.campaignId, recipient_count: 2, status: "draft" });
  });

  it("still rejects a blank audience even with the confirm flag", async () => {
    await expect(
      invoke(broadcastsFns.createBroadcast, { title: "x", audience: {}, confirmMassSend: true }, ctx()),
    ).rejects.toThrow(/audience/i);
  });

  it("passes an explicit non-everyone audience without the flag", async () => {
    await expect(
      invoke(
        broadcastsFns.createBroadcast,
        { title: "Hosts only", audience: { roles: ["host"] } },
        ctx(),
      ),
    ).resolves.toMatchObject({ id: cfg.campaignId });
  });
});
