import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Fake database, push path and mail sender. Nothing reaches Supabase, FCM or the mail provider.
const db = vi.hoisted(() => {
  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const state = {
    sessions: [] as Array<Record<string, any>>,
    participants: [] as Array<Record<string, any>>,
    reviews: [] as Array<Record<string, any>>,
    profiles: [] as Array<Record<string, any>>,
    history: [] as Array<Record<string, any>>,
    users: new Map<string, { email: string }>(),
    reads: [] as string[],
    rpcCalls: [] as Array<{ name: string; args: Record<string, any> }>,
    rpcFailFor: new Set<string>(),
    notifyCalls: [] as Array<Record<string, any>>,
    emailCalls: [] as Array<Record<string, any>>,
    emailBehaviour: (async (_args: Record<string, any>): Promise<any> => ({ sent: true, messageId: "m-1" })) as (
      args: Record<string, any>,
    ) => Promise<any>,
    authResponse: null as Response | null,
    requireCronAuth: null as unknown as ReturnType<typeof vi.fn>,
  };

  const rowsOf = (table: string): Array<Record<string, any>> => {
    switch (table) {
      case "sessions":
        return state.sessions;
      case "session_participants":
        return state.participants;
      case "session_reviews":
        return state.reviews;
      case "profiles_private":
        return state.profiles;
      case "notification_history":
        return state.history;
      default:
        return [];
    }
  };

  const fromTable = (table: string) => {
    const filters: Array<(row: Record<string, any>) => boolean> = [];
    let orderBy: { column: string; ascending: boolean } | null = null;
    let rowLimit: number | null = null;
    const run = () => {
      state.reads.push(table);
      let out = rowsOf(table).filter((row) => filters.every((f) => f(row)));
      if (orderBy) {
        const { column, ascending } = orderBy;
        out = [...out].sort((a, b) => {
          const av = a[column] ?? "";
          const bv = b[column] ?? "";
          if (av === bv) return 0;
          return (av < bv ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      if (rowLimit !== null) out = out.slice(0, rowLimit);
      return out;
    };
    const q: any = {
      select: () => q,
      eq: (c: string, v: unknown) => {
        filters.push((r) => r[c] === v);
        return q;
      },
      neq: (c: string, v: unknown) => {
        filters.push((r) => r[c] !== v);
        return q;
      },
      in: (c: string, vs: unknown[]) => {
        filters.push((r) => vs.includes(r[c]));
        return q;
      },
      like: (c: string, pattern: string) => {
        const re = new RegExp(`^${pattern.split("%").map(escapeRegExp).join(".*")}$`);
        filters.push((r) => re.test(String(r[c] ?? "")));
        return q;
      },
      gte: (c: string, v: unknown) => {
        filters.push((r) => r[c] != null && r[c] >= (v as any));
        return q;
      },
      lte: (c: string, v: unknown) => {
        filters.push((r) => r[c] != null && r[c] <= (v as any));
        return q;
      },
      order: (c: string, opts?: { ascending?: boolean }) => {
        orderBy = { column: c, ascending: opts?.ascending !== false };
        return q;
      },
      limit: (n: number) => {
        rowLimit = n;
        return q;
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: run(), error: null }).then(resolve, reject),
    };
    return q;
  };

  const client = {
    from: (table: string) => fromTable(table),
    rpc: async (name: string, args: Record<string, any>) => {
      state.rpcCalls.push({ name, args });
      const fail = name === "create_notification" && state.rpcFailFor.has(String(args._user_id));
      return { data: null, error: fail ? { message: "rpc refused" } : null };
    },
    auth: {
      admin: {
        getUserById: async (id: string) => {
          const user = state.users.get(id);
          return { data: { user: user ? { email: user.email } : null }, error: null };
        },
      },
    },
  };

  const notifyUsers = async (args: Record<string, any>) => {
    state.notifyCalls.push(args);
    let created = 0;
    for (const uid of args.userIds as string[]) {
      const exists = state.history.some((h) => h.user_id === uid && h.dedupe_key === args.dedupeKey);
      if (!exists) {
        state.history.push({ user_id: uid, dedupe_key: args.dedupeKey, category: args.category });
        created += 1;
      }
    }
    return { ok: true, attempted: args.userIds.length, history: created, steps: [] };
  };

  const sendTransactionalEmailServer = async (args: Record<string, any>) => {
    state.emailCalls.push(args);
    return state.emailBehaviour(args);
  };

  return { state, client, notifyUsers, sendTransactionalEmailServer };
});

const state = db.state;

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (path: string) => (options: unknown) => ({ path, options }),
}));
vi.mock("@/lib/cron-auth.server", () => ({
  requireCronAuth: (...args: unknown[]) => (db.state.requireCronAuth as any)(...args),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: db.client,
}));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: db.notifyUsers,
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: db.sendTransactionalEmailServer,
}));

import { Route } from "@/routes/api/public/hooks/session-review-reminders";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
// 2026-11-07 20:00 Malaysia time.
const NOW = Date.UTC(2026, 10, 7, 12, 0);
const URL_ = "https://ilwirsports.app/api/public/hooks/session-review-reminders";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const sid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const iso = (ms: number) => new Date(ms).toISOString();

function seedSession(over: Record<string, unknown> & { id: string }) {
  const row = {
    title: "Saturday futsal",
    host_id: "host-1",
    start_at: iso(NOW + 6 * HOUR),
    end_at: iso(NOW + 8 * HOUR),
    status: "scheduled",
    visibility: "public",
    ...over,
  };
  state.sessions.push(row);
  return row;
}

function seedPlayers(sessionId: string, players: Array<{ user_id: string; status?: string; moderation_status?: string }>) {
  for (const p of players) {
    state.participants.push({
      session_id: sessionId,
      user_id: p.user_id,
      status: p.status ?? "joined",
      moderation_status: p.moderation_status ?? "active",
    });
  }
}

function seedUser(id: string, email: string | null) {
  if (email) state.users.set(id, { email });
}

async function post(headers: Record<string, string> = { authorization: "Bearer test-cron-secret" }) {
  const handler = (Route as any).options.server.handlers.POST;
  const response: Response = await handler({
    request: new Request(URL_, { method: "POST", headers }),
  });
  return response;
}

async function postJson() {
  const response = await post();
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  state.sessions = [];
  state.participants = [];
  state.reviews = [];
  state.profiles = [];
  state.history = [];
  state.users = new Map();
  state.reads = [];
  state.rpcCalls = [];
  state.rpcFailFor = new Set();
  state.notifyCalls = [];
  state.emailCalls = [];
  state.emailBehaviour = async () => ({ sent: true, messageId: "m-1" });
  state.authResponse = null;
  state.requireCronAuth = vi.fn(async () => state.authResponse);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("session review reminder hook: mounting and auth", () => {
  it("is a POST-only route mounted at its own path", () => {
    expect((Route as any).path).toBe("/api/public/hooks/session-review-reminders");
    expect(Object.keys((Route as any).options.server.handlers)).toEqual(["POST"]);
  });

  it("refuses a caller without the cron bearer and reads nothing", async () => {
    seedUser("host-1", "host@example.test");
    seedSession({ id: sid(1) });
    state.authResponse = new Response("Unauthorized", { status: 401 });

    const response = await post({});
    expect(response.status).toBe(401);
    expect(state.reads).toEqual([]);
    expect(state.notifyCalls).toEqual([]);
    expect(state.emailCalls).toEqual([]);
  });
});

describe("session review reminder hook: batches", () => {
  it("reads at most 25 sessions a run, soonest first, and says there is more", async () => {
    for (let i = 0; i < 30; i += 1) {
      const host = `host-${i}`;
      seedUser(host, `host${i}@example.test`);
      seedSession({ id: sid(i), host_id: host, start_at: iso(NOW + (i + 1) * 10 * MIN), end_at: iso(NOW + (i + 1) * 10 * MIN + HOUR) });
    }

    const { status, body } = await postJson();
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, sessions: 25, has_more: true });
    expect(state.notifyCalls).toHaveLength(25);
    const keys = state.notifyCalls.map((c) => c.dedupeKey as string);
    expect(keys[0]).toContain(sid(0));
    expect(keys.some((k) => k.includes(sid(29)))).toBe(false);
  });

  it("skips cancelled and [QA] sessions completely", async () => {
    seedUser("host-1", "host@example.test");
    seedPlayers(sid(2), [{ user_id: "p-1" }]);
    seedSession({ id: sid(2), status: "cancelled" });
    seedSession({ id: sid(3), title: "[QA] Futsal smoke" });

    const { body } = await postJson();
    expect(body).toMatchObject({ ok: true, planned: 0, delivered: 0 });
    expect(state.notifyCalls).toEqual([]);
    expect(state.emailCalls).toEqual([]);
  });
});

describe("session review reminder hook: delivery", () => {
  it("sends the host headsup as a push claim, a bell row and an email, all keyed by the dedupe key", async () => {
    seedUser("host-1", "host@example.test");
    seedSession({ id: sid(4) });

    const { body } = await postJson();
    const key = `session_review_reminder:host_headsup:${sid(4)}:host-1`;

    expect(body).toMatchObject({ ok: true, planned: 1, delivered: 1, emailed: 1 });
    expect(state.notifyCalls).toHaveLength(1);
    expect(state.notifyCalls[0]).toMatchObject({ userIds: ["host-1"], category: "sessions", dedupeKey: key });

    const bell = state.rpcCalls.filter((c) => c.name === "create_notification");
    expect(bell).toHaveLength(1);
    expect(bell[0].args).toMatchObject({
      _user_id: "host-1",
      _type: "session_review_reminder",
      _link: `/sessions/${sid(4)}`,
    });
    expect(Object.keys(bell[0].args)).not.toContain("_dedupe_key");

    expect(state.emailCalls).toHaveLength(1);
    expect(state.emailCalls[0]).toMatchObject({
      templateName: "session-review-headsup",
      recipientEmail: "host@example.test",
      idempotencyKey: key,
    });
  });

  it("does not send a second copy on the next run, because the claim is already recorded", async () => {
    seedUser("host-1", "host@example.test");
    seedSession({ id: sid(5) });

    await postJson();
    const second = await postJson();

    expect(second.body).toMatchObject({ ok: true, planned: 0, delivered: 0 });
    expect(state.notifyCalls).toHaveLength(1);
    expect(state.emailCalls).toHaveLength(1);
    expect(state.rpcCalls.filter((c) => c.name === "create_notification")).toHaveLength(1);
  });

  it("returns counts only, never an address, an id or a title", async () => {
    seedUser("host-1", "host@example.test");
    seedPlayers(sid(6), [{ user_id: "player-a" }]);
    seedUser("player-a", "player.a@example.test");
    seedSession({ id: sid(6), title: "Secret pitch name" });

    const response = await post();
    const text = await response.text();
    expect(text).not.toMatch(/@/);
    expect(text).not.toMatch(UUID);
    expect(text).not.toContain("Secret pitch name");
    const parsed = JSON.parse(text) as Record<string, unknown>;
    for (const [key, value] of Object.entries(parsed)) {
      expect(["number", "boolean"].includes(typeof value), `${key} is not a count or flag`).toBe(true);
    }
  });

  it("one email that throws does not stop the batch, and the address is never logged", async () => {
    seedUser("host-1", "host@example.test");
    seedPlayers(sid(7), [{ user_id: "player-a" }, { user_id: "player-b" }]);
    seedUser("player-a", "a.player@example.test");
    seedUser("player-b", "b.player@example.test");
    seedSession({ id: sid(7), start_at: iso(NOW + 6 * HOUR) });
    state.emailBehaviour = async (args) => {
      if (args.recipientEmail === "a.player@example.test") throw new Error("provider 500 for a.player@example.test");
      return { sent: true, messageId: "m-2" };
    };

    const { body } = await postJson();
    expect(body).toMatchObject({ ok: true, emailed: 2, email_failed: 1 });
    // Claim-first: the failed player still had the in-app row and push recorded.
    expect(state.notifyCalls.map((c) => c.userIds[0]).sort()).toEqual(["host-1", "player-a", "player-b"]);

    const logged = JSON.stringify([...(console.warn as any).mock.calls, ...(console.error as any).mock.calls]);
    expect(logged).not.toContain("@");
  });

  it("counts a provider failure that comes back as a result rather than a throw", async () => {
    seedUser("host-1", "host@example.test");
    seedSession({ id: sid(8) });
    state.emailBehaviour = async () => ({ sent: false, reason: "send_failed:boom" });

    const { body } = await postJson();
    expect(body).toMatchObject({ ok: true, email_failed: 1, emailed: 0 });
  });

  it("a suppressed recipient is not an error", async () => {
    seedUser("host-1", "host@example.test");
    seedSession({ id: sid(9) });
    state.emailBehaviour = async () => ({ sent: false, reason: "suppressed" });

    const { status, body } = await postJson();
    expect(status).toBe(200);
    expect(body).toMatchObject({ ok: true, email_failed: 0, email_suppressed: 1, delivered: 1 });
    expect(state.notifyCalls).toHaveLength(1);
  });

  it("a recipient with no email address still gets the push and the bell row, and no email is attempted", async () => {
    seedUser("host-1", null);
    seedSession({ id: sid(10) });

    const { body } = await postJson();
    expect(body).toMatchObject({ ok: true, delivered: 1, email_suppressed: 1, emailed: 0 });
    expect(state.emailCalls).toEqual([]);
    expect(state.rpcCalls.filter((c) => c.name === "create_notification")).toHaveLength(1);
  });

  it("defers a recipient who is inside their quiet hours without counting a failure", async () => {
    seedUser("host-1", "host@example.test");
    seedPlayers(sid(11), [{ user_id: "player-quiet" }, { user_id: "player-awake" }]);
    seedUser("player-quiet", "quiet@example.test");
    seedUser("player-awake", "awake@example.test");
    // 20:00 Malaysia time sits inside this 19:00-21:00 window.
    state.profiles.push({
      id: "player-quiet",
      notif_quiet_start: "19:00",
      notif_quiet_end: "21:00",
      reminder_timezone: "Asia/Kuala_Lumpur",
    });
    seedSession({ id: sid(11), start_at: iso(NOW + 6 * HOUR) });

    const { body } = await postJson();
    const claimed = state.notifyCalls.map((c) => c.userIds[0]);
    expect(claimed).not.toContain("player-quiet");
    expect(claimed).toContain("player-awake");
    expect(body).toMatchObject({ ok: true, failed: 0 });
  });

  it("a failed bell row is logged and does not stop the batch", async () => {
    seedUser("host-1", "host@example.test");
    seedUser("host-2", "host2@example.test");
    seedSession({ id: sid(12), host_id: "host-1" });
    seedSession({ id: sid(13), host_id: "host-2" });
    state.rpcFailFor = new Set(["host-1"]);

    const { body } = await postJson();
    expect(body).toMatchObject({ ok: true, bell_failed: 1, delivered: 2 });
    expect(state.notifyCalls.map((c) => c.userIds[0]).sort()).toEqual(["host-1", "host-2"]);
  });
});

describe("session review reminder hook: the host follow-up rule", () => {
  // The session ended 25 hours ago, so the follow-up window is open.
  const endedAt = NOW - 25 * HOUR;
  const players = ["a", "b", "c", "d"].map((id) => ({ user_id: `player-${id}` }));

  function seedEnded(id: number) {
    seedUser("host-1", "host@example.test");
    seedPlayers(sid(id), players);
    seedSession({ id: sid(id), start_at: iso(endedAt - 2 * HOUR), end_at: iso(endedAt) });
  }

  it("does not send the follow-up when half or more of the players have reviewed", async () => {
    seedEnded(20);
    state.reviews.push({ session_id: sid(20), reviewer_id: "player-a" }, { session_id: sid(20), reviewer_id: "player-b" });

    await postJson();
    const followups = state.notifyCalls.filter((c) => String(c.dedupeKey).includes(":host_followup:"));
    expect(followups).toEqual([]);
  });

  it("sends the follow-up when fewer than half of the players have reviewed", async () => {
    seedEnded(21);
    state.reviews.push({ session_id: sid(21), reviewer_id: "player-a" });

    await postJson();
    const followups = state.notifyCalls.filter((c) => String(c.dedupeKey).includes(":host_followup:"));
    expect(followups).toHaveLength(1);
    expect(followups[0].dedupeKey).toBe(`session_review_reminder:host_followup:${sid(21)}:host-1`);
  });
});

describe("session review reminder hook: the window closes", () => {
  it("an ended session older than the 14-day review window produces nothing", async () => {
    seedUser("host-1", "host@example.test");
    seedPlayers(sid(30), [{ user_id: "player-old" }]);
    seedSession({ id: sid(30), start_at: iso(NOW - 16 * DAY), end_at: iso(NOW - 15 * DAY) });

    const { body } = await postJson();
    expect(body).toMatchObject({ ok: true, planned: 0 });
    expect(state.notifyCalls).toEqual([]);
  });
});
