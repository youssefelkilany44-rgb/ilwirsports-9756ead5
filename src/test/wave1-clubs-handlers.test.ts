import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const IDS = {
  club: "11111111-1111-4111-8111-111111111111",
  otherClub: "22222222-2222-4222-8222-222222222222",
  channel: "33333333-3333-4333-8333-333333333333",
  otherChannel: "44444444-4444-4444-8444-444444444444",
  message: "55555555-5555-4555-8555-555555555555",
  session: "66666666-6666-4666-8666-666666666666",
};

const USERS = {
  owner: "user-owner",
  member: "user-member",
  admin: "user-admin",
  outsider: "user-outsider",
};

type Query = {
  table: string;
  source: "admin" | "context";
  operation: "select" | "insert" | "update" | "delete" | "upsert";
  fields?: string;
  payload?: unknown;
  filters: Record<string, unknown>;
};

type Scenario = {
  mode: "announcement" | "chat" | "signal";
  queryLog: Query[];
  club?: Record<string, unknown> | null;
  member?: Record<string, unknown> | null;
  membersForNotify?: Array<{ user_id: string }>;
  insertedAnnouncement?: Record<string, unknown> | null;
  mainChannel?: Record<string, unknown> | null;
  message?: Record<string, unknown> | null;
  messageChannel?: Record<string, unknown> | null;
  messages?: Array<Record<string, unknown>>;
  session?: Record<string, unknown> | null;
  adminRow?: Record<string, unknown> | null;
  cityRows?: Array<{ id: string }>;
  sportRows?: Array<{ user_id: string }>;
  historyRows?: Array<Record<string, unknown>>;
};

const state = vi.hoisted(() => ({
  adminFrom: vi.fn(),
  broadcast: vi.fn(),
  membership: vi.fn(),
  notifyUsers: vi.fn(),
  recordAdminAudit: vi.fn(),
}));

let scenario: Scenario;

function createQuery(table: string, source: Query["source"]): Query & Record<string, any> {
  const query = {
    table,
    source,
    operation: "select" as Query["operation"],
    filters: {},
    select(fields: string) {
      query.fields = fields;
      return query;
    },
    eq(field: string, value: unknown) {
      query.filters[field] = value;
      return query;
    },
    in(field: string, value: unknown[]) {
      query.filters[field] = value;
      return query;
    },
    is(field: string, value: unknown) {
      query.filters[field] = value;
      return query;
    },
    gte(field: string, value: unknown) {
      query.filters[field] = value;
      return query;
    },
    lt(field: string, value: unknown) {
      query.filters[field] = value;
      return query;
    },
    order() {
      return query;
    },
    limit() {
      return query;
    },
    insert(payload: unknown) {
      query.operation = "insert";
      query.payload = payload;
      return query;
    },
    update(payload: unknown) {
      query.operation = "update";
      query.payload = payload;
      return query;
    },
    delete() {
      query.operation = "delete";
      return query;
    },
    upsert(payload: unknown) {
      query.operation = "upsert";
      query.payload = payload;
      return query;
    },
    maybeSingle: async () => resolveQuery(query),
    single: async () => resolveQuery(query),
    then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
      Promise.resolve(resolveQuery(query)).then(resolve, reject),
  } as Query & Record<string, any>;
  scenario.queryLog.push(query);
  return query;
}

function resolveQuery(query: Query): unknown {
  if (scenario.mode === "announcement") {
    if (query.table === "clubs") return { data: scenario.club ?? null, error: null };
    if (query.table === "club_members") {
      if (query.fields?.includes("user_id")) {
        return { data: scenario.membersForNotify ?? [], error: null };
      }
      return { data: scenario.member ?? null, error: null };
    }
    if (query.table === "club_announcements" && query.operation === "insert") {
      return { data: scenario.insertedAnnouncement ?? null, error: null };
    }
    return { data: null, error: null };
  }

  if (scenario.mode === "chat") {
    if (query.table === "club_members") return { data: scenario.member ?? null, error: null };
    if (query.table === "clubs") return { data: scenario.club ?? null, error: null };
    if (query.table === "club_chat_channels") {
      if (query.filters.id === IDS.otherChannel || query.fields === "club_id") {
        return { data: scenario.messageChannel ?? null, error: null };
      }
      return { data: scenario.mainChannel ?? null, error: null };
    }
    if (query.table === "user_blocks") return { data: [], error: null };
    if (query.table === "club_member_mutes") return { data: null, error: null };
    if (query.table === "club_chat_messages") {
      if (query.operation === "insert") {
        return {
          data:
            scenario.message ?? {
              id: IDS.message,
              channel_id: IDS.channel,
              sender_id: USERS.member,
              body: "hello",
              deleted_at: null,
              created_at: "2026-09-08T04:00:00Z",
            },
          error: null,
        };
      }
      if (query.operation === "update") return { data: null, error: null, count: 1 };
      if (query.filters.id === IDS.message) return { data: scenario.message ?? null, error: null };
      return { data: scenario.messages ?? [], error: null };
    }
    if (query.table === "club_chat_moderation_logs") return { data: null, error: null };
    return { data: null, error: null };
  }

  if (query.source === "context" && query.table === "sessions") {
    return { data: scenario.session ?? null, error: null };
  }
  if (query.source === "context" && query.table === "user_roles") {
    return { data: scenario.adminRow ?? null, error: null };
  }
  if (query.source === "context" && query.table === "profiles") {
    return { data: { city: "Kuala Lumpur" }, error: null };
  }
  if (query.source === "context" && query.table === "sports") {
    return { data: { name: "Football" }, error: null };
  }
  if (query.table === "profiles") return { data: scenario.cityRows ?? [], error: null };
  if (query.table === "user_sports") return { data: scenario.sportRows ?? [], error: null };
  if (query.table === "notification_history") return { data: scenario.historyRows ?? [], error: null };
  if (query.table === "session_participants") return { data: null, count: 0, error: null };
  return { data: null, error: null };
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
      inputValidator: (validator: unknown) => {
        builder.validator = validator;
        return builder;
      },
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
vi.mock("@/lib/membership.functions", () => ({
  resolveActiveMembershipTier: (...args: unknown[]) => state.membership(...args),
}));
vi.mock("@/lib/session-broadcast.server", () => ({
  broadcastNewSession: (...args: unknown[]) => state.broadcast(...args),
}));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: (...args: unknown[]) => state.notifyUsers(...args),
}));
vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: (...args: unknown[]) => state.recordAdminAudit(...args),
}));

let chatFns: typeof import("@/lib/club-chat.functions");
let clubFns: typeof import("@/lib/clubs.functions");
let signalFns: typeof import("@/lib/session-signal.functions");

beforeAll(async () => {
  [chatFns, clubFns, signalFns] = await Promise.all([
    import("@/lib/club-chat.functions"),
    import("@/lib/clubs.functions"),
    import("@/lib/session-signal.functions"),
  ]);
});

beforeEach(() => {
  scenario = { mode: "chat", queryLog: [] };
  state.adminFrom.mockClear();
  state.broadcast.mockReset();
  state.membership.mockReset();
  state.notifyUsers.mockReset();
  state.recordAdminAudit.mockReset();
  state.adminFrom.mockImplementation((table: string) => createQuery(table, "admin"));
  state.notifyUsers.mockResolvedValue({ ok: true });
  state.recordAdminAudit.mockResolvedValue(undefined);
  state.membership.mockResolvedValue({ ok: true, tier: "free" });
  state.broadcast.mockResolvedValue({ broadcast: false, reason: "no_audience", recipients: 0, tier: null });
});

describe("Wave 1 club announcement handler", () => {
  const announcement = {
    clubId: IDS.club,
    title: "Saturday session",
    body: "Meet at 9am",
  };

  it("allows an owner without a membership row to post to a community club", async () => {
    scenario = {
      mode: "announcement",
      queryLog: [],
      club: { owner_id: USERS.owner, listing_kind: "community", name: "ILWIR Club" },
      member: null,
      membersForNotify: [],
      insertedAnnouncement: { id: IDS.message },
    };

    await expect(
      invoke(clubFns.postAnnouncement, announcement, {
        userId: USERS.owner,
        supabase: contextDb(),
      }),
    ).resolves.toEqual({ ok: true });
    expect(state.notifyUsers).not.toHaveBeenCalled();
  });

  it("allows an authorized admin membership row and rejects an outsider", async () => {
    scenario = {
      mode: "announcement",
      queryLog: [],
      club: { owner_id: USERS.owner, listing_kind: "community", name: "ILWIR Club" },
      member: { role: "admin" },
      membersForNotify: [],
      insertedAnnouncement: { id: IDS.message },
    };
    await expect(
      invoke(clubFns.postAnnouncement, announcement, {
        userId: USERS.admin,
        supabase: contextDb(),
      }),
    ).resolves.toEqual({ ok: true });

    const contextFrom = vi.fn((table: string) => createQuery(table, "context"));
    scenario = {
      mode: "announcement",
      queryLog: [],
      club: { owner_id: USERS.owner, listing_kind: "community" },
      member: null,
      insertedAnnouncement: { id: IDS.message },
    };
    await expect(
      invoke(clubFns.postAnnouncement, announcement, {
        userId: USERS.outsider,
        supabase: { from: contextFrom },
      }),
    ).rejects.toThrow("Only club captains");
    expect(contextFrom).not.toHaveBeenCalled();
  });

  it("does not treat a seeded directory owner as club staff", async () => {
    scenario = {
      mode: "announcement",
      queryLog: [],
      club: { owner_id: USERS.owner, listing_kind: "directory" },
      member: null,
      insertedAnnouncement: { id: IDS.message },
    };
    await expect(
      invoke(clubFns.postAnnouncement, announcement, {
        userId: USERS.owner,
        supabase: contextDb(),
      }),
    ).rejects.toThrow("Only club captains");
  });
});

describe("Wave 1 club chat handler", () => {
  const chatInput = { clubId: IDS.club, limit: 50 };

  function configureChat(userId: string | null, member: Record<string, unknown> | null, ownerId = USERS.owner) {
    scenario = {
      mode: "chat",
      queryLog: [],
      club: { owner_id: ownerId, listing_kind: "community" },
      member,
      mainChannel: {
        id: IDS.channel,
        club_id: IDS.club,
        enabled: true,
        retention_days: 90,
        created_at: "2026-09-08T00:00:00Z",
        updated_at: "2026-09-08T00:00:00Z",
      },
      messages: [
        {
          id: IDS.message,
          channel_id: IDS.channel,
          sender_id: USERS.member,
          body: "private club message",
          deleted_at: null,
          created_at: "2026-09-08T04:00:00Z",
        },
      ],
    };
    return { userId, supabase: contextDb() };
  }

  it("returns restricted state for a guest and never queries private messages", async () => {
    const context = configureChat(null, null);
    const result = await invoke(chatFns.getClubChatMessages, chatInput, context);
    expect(result.status).toBe("restricted");
    expect(scenario.queryLog.some((q) => q.table === "club_chat_messages")).toBe(false);
  });

  it("returns restricted state for an outsider", async () => {
    const context = configureChat(USERS.outsider, null);
    const result = await invoke(chatFns.getClubChatMessages, chatInput, context);
    expect(result.status).toBe("restricted");
    expect(result.messages).toEqual([]);
    expect(scenario.queryLog.some((q) => q.source === "admin")).toBe(false);
  });

  it("allows a member and an owner to read the private channel", async () => {
    const memberContext = configureChat(USERS.member, { role: "member" });
    const memberResult = await invoke(
      chatFns.getClubChatMessages,
      chatInput,
      memberContext,
    );
    expect(memberResult.status).toBe("ok");
    expect(memberResult.messages).toHaveLength(1);
    expect(
      scenario.queryLog
        .filter((q) => ["club_members", "clubs", "user_blocks", "club_chat_messages", "club_member_mutes"].includes(q.table))
        .every((q) => q.source === "context"),
    ).toBe(true);

    const ownerResult = await invoke(
      chatFns.getClubChatMessages,
      chatInput,
      configureChat(USERS.owner, null),
    );
    expect(ownerResult.status).toBe("ok");
    expect(ownerResult.messages).toHaveLength(1);
  });

  it("prevents an admin from deleting a message belonging to another club", async () => {
    scenario = {
      mode: "chat",
      queryLog: [],
      club: { owner_id: USERS.admin, listing_kind: "community" },
      member: { role: "admin" },
      message: { sender_id: USERS.member, channel_id: IDS.otherChannel },
      messageChannel: { club_id: IDS.otherClub },
    };
    await expect(
      invoke(chatFns.deleteClubChatMessage, {
        clubId: IDS.club,
        messageId: IDS.message,
        reason: "moderation",
      }, { userId: USERS.admin, supabase: contextDb() }),
    ).rejects.toThrow("does not belong to this club");
    expect(scenario.queryLog.some((q) => q.operation === "update")).toBe(false);
  });
});

describe("Wave 1 Session Signal handler", () => {
  function configureSignal(userId: string, adminRow: Record<string, unknown> | null) {
    scenario = {
      mode: "signal",
      queryLog: [],
      session: {
        id: IDS.session,
        host_id: USERS.admin,
        title: "Friday football",
        city: "Kuala Lumpur",
        sport_id: "sport-football",
      },
      adminRow,
      cityRows: [{ id: USERS.outsider }],
      sportRows: [{ user_id: USERS.outsider }],
      historyRows: [],
    };
    return { userId, supabase: contextDb() };
  }

  it("passes the existing platform-admin permission into a retry", async () => {
    state.broadcast.mockResolvedValue({ broadcast: false, reason: "no_audience", recipients: 0, tier: "city_sport" });
    await invoke(
      signalFns.retrySessionSignal,
      { sessionId: IDS.session, test: false },
      configureSignal(USERS.admin, { role: "admin" }),
    );
    expect(state.broadcast).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: IDS.session, isAdmin: true }),
    );
  });

  it("keeps a non-host outside the status and retry handlers", async () => {
    scenario = {
      mode: "signal",
      queryLog: [],
      session: {
        id: IDS.session,
        host_id: USERS.owner,
        title: "Friday football",
        city: "Kuala Lumpur",
        sport_id: "sport-football",
      },
      adminRow: null,
    };
    await expect(
      invoke(signalFns.getSessionSignalStatus, { sessionId: IDS.session }, configureSignal(USERS.outsider, null)),
    ).rejects.toThrow("Only the session host");
    await expect(
      invoke(signalFns.retrySessionSignal, { sessionId: IDS.session }, configureSignal(USERS.outsider, null)),
    ).rejects.toThrow("Only the session host");
    expect(state.broadcast).not.toHaveBeenCalled();
  });

  it("stub-gates test retries before the provider boundary", async () => {
    const result = await invoke(
      signalFns.retrySessionSignal,
      { sessionId: IDS.session, test: true },
      configureSignal(USERS.admin, { role: "admin" }),
    );
    expect(result).toEqual({ broadcast: false, reason: "test_stub", recipients: 0, tier: null });
    expect(state.broadcast).not.toHaveBeenCalled();
  });
});
