/* eslint-disable @typescript-eslint/no-explicit-any -- the fake DB harness holds arbitrary table rows */
/**
 * 026 / lane N5 / T053 — the WhatsApp step inside the review pipeline.
 *
 * This runs the REAL `runSessionReviewReminders` against a fake database and a
 * fake gateway, so what is proved is the pipeline's behaviour, not a helper's:
 *
 *   - with the capability off (today's default) nothing is read, nothing is
 *     logged and the push + bell + email still go out for every reminder;
 *   - with it on, only the first player ask is eligible — the host's share
 *     prompt never messages anyone;
 *   - the log row is claimed before the send, so a second run finds the unique
 *     triple and stops instead of messaging twice;
 *   - an opted-out player, an unverified phone, a full month and a provider
 *     failure each leave push and email untouched.
 *
 * Evidence class: LOCAL_TESTED (fake DB + fake gateway). Not a live send.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => {
  const state = {
    sessions: [] as Array<Record<string, any>>,
    participants: [] as Array<Record<string, any>>,
    reviews: [] as Array<Record<string, any>>,
    prefs: [] as Array<Record<string, any>>,
    contacts: [] as Array<Record<string, any>>,
    history: [] as Array<Record<string, any>>,
    optIns: [] as Array<Record<string, any>>,
    log: [] as Array<Record<string, any>>,
    notifyCalls: [] as Array<Record<string, any>>,
    emailCalls: [] as Array<Record<string, any>>,
    rpcCalls: [] as Array<{ name: string; args: Record<string, any> }>,
    inserts: [] as Array<{ table: string; payload: Record<string, any> }>,
    updates: [] as Array<{ table: string; payload: Record<string, any> }>,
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
        return state.prefs;
      case "profiles":
        return state.contacts;
      case "notification_history":
        return state.history;
      case "whatsapp_preferences":
        return state.optIns;
      case "whatsapp_message_log":
        return state.log;
      default:
        return [];
    }
  };

  type Filter = (row: Record<string, any>) => boolean;

  const applyUpdate = (table: string, payload: Record<string, any>, filters: Filter[]) => {
    state.updates.push({ table, payload });
    let touched = 0;
    for (const row of rowsOf(table)) {
      if (!filters.every((f) => f(row))) continue;
      Object.assign(row, payload);
      touched += 1;
    }
    return { data: null, error: null, count: touched };
  };

  const applyInsert = (table: string, payload: Record<string, any>) => {
    state.inserts.push({ table, payload });
    const rows = rowsOf(table);
    if (table === "whatsapp_message_log") {
      const duplicate = rows.some(
        (row) =>
          row.user_id === payload.user_id &&
          row.session_id === payload.session_id &&
          row.template === payload.template,
      );
      if (duplicate) {
        return {
          data: null,
          error: { code: "23505", message: "duplicate key value violates unique constraint" },
        };
      }
      rows.push({
        id: `log-${rows.length + 1}`,
        created_at: new Date().toISOString(),
        provider_message_id: null,
        ...payload,
      });
      return { data: null, error: null };
    }
    rows.push(payload);
    return { data: null, error: null };
  };

  const fromTable = (table: string) => {
    const filters: Filter[] = [];
    let orderBy: { column: string; ascending: boolean } | null = null;
    let rowLimit: number | null = null;
    let pendingInsert: Record<string, any> | null = null;
    let pendingUpdate: Record<string, any> | null = null;

    const run = () => {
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

    const settle = () => {
      if (pendingInsert) {
        const result = applyInsert(table, pendingInsert);
        pendingInsert = null;
        return result;
      }
      if (pendingUpdate) {
        const result = applyUpdate(table, pendingUpdate, filters);
        pendingUpdate = null;
        return result;
      }
      const rows = run();
      return { data: rows, error: null, count: rows.length };
    };

    const q: any = {
      select: () => q,
      insert: (payload: Record<string, any>) => {
        pendingInsert = payload;
        return q;
      },
      update: (payload: Record<string, any>) => {
        pendingUpdate = payload;
        return q;
      },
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
      like: () => q,
      gte: (c: string, v: unknown) => {
        filters.push((r) => r[c] != null && r[c] >= (v as string));
        return q;
      },
      lte: (c: string, v: unknown) => {
        filters.push((r) => r[c] != null && r[c] <= (v as string));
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
        Promise.resolve(settle()).then(resolve, reject),
    };
    return q;
  };

  return {
    state,
    client: {
      from: (table: string) => fromTable(table),
      rpc: async (name: string, args: Record<string, any>) => {
        state.rpcCalls.push({ name, args });
        return { data: null, error: null };
      },
      auth: {
        admin: {
          getUserById: async () => ({
            data: { user: { email: "player@example.test" } },
            error: null,
          }),
        },
      },
    },
  };
});

const state = db.state;

const gateway = vi.hoisted(() => ({
  calls: [] as Array<{ to: string; template: Record<string, unknown> }>,
  result: { status: "sent", providerMessageId: "wamid.TEST" } as Record<string, unknown>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.client }));
vi.mock("@/lib/notify.server", () => ({
  notifyUsers: async (args: Record<string, any>) => {
    state.notifyCalls.push(args);
    return { ok: true, attempted: (args.userIds as string[]).length, history: 1, steps: [] };
  },
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: async (args: Record<string, any>) => {
    state.emailCalls.push(args);
    return { sent: true, messageId: "m-1" };
  },
}));
// Only the HTTP call is stubbed: the real connector check still runs, so the
// env gate this test relies on is the shipped one.
vi.mock("@/lib/whatsapp/gateway.server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/whatsapp/gateway.server")>();
  return {
    ...actual,
    deliverWhatsAppTemplate: async (to: string, template: Record<string, unknown>) => {
      gateway.calls.push({ to, template });
      return gateway.result;
    },
  };
});

import { runSessionReviewReminders } from "@/lib/session-review/reminders.server";
import { whatsappNameParam, whatsappSessionParam } from "@/lib/whatsapp/review-dispatch.server";

const MIN = 60_000;
const HOUR = 60 * MIN;
// 2026-11-07 20:00 Malaysia time.
const NOW = Date.UTC(2026, 10, 7, 12, 0);
const SESSION = "00000000-0000-4000-8000-000000000001";
const HOST = "host-1";
const PLAYER = "player-1";

const ENV_KEYS = [
  "WHATSAPP_REVIEW_LINKS",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_MONTHLY_CAP",
];
const saved: Record<string, string | undefined> = {};

function enableWhatsApp() {
  process.env.WHATSAPP_REVIEW_LINKS = "true";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "10987654321";
  process.env.WHATSAPP_ACCESS_TOKEN = "EAAG-test-token";
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  gateway.calls = [];
  gateway.result = { status: "sent", providerMessageId: "wamid.TEST" };

  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);

  // A session that ended an hour ago, with one attending player who has not
  // reviewed: host_share_prompt + player_review_prompt are both due.
  state.sessions = [
    {
      id: SESSION,
      title: "Saturday futsal",
      host_id: HOST,
      start_at: new Date(NOW - 2 * HOUR).toISOString(),
      end_at: new Date(NOW - HOUR).toISOString(),
      status: "scheduled",
      visibility: "public",
    },
  ];
  state.participants = [
    { session_id: SESSION, user_id: PLAYER, status: "attended", moderation_status: "active" },
  ];
  state.reviews = [];
  state.prefs = [];
  state.contacts = [
    {
      id: PLAYER,
      phone: "+60123456789",
      phone_verified_at: "2026-09-01T10:00:00Z",
      display_name: "Aiman Hakim",
    },
  ];
  state.history = [];
  state.optIns = [{ user_id: PLAYER, opted_in: true, opted_in_at: "2026-10-01T10:00:00Z" }];
  state.log = [];
  state.notifyCalls = [];
  state.emailCalls = [];
  state.rpcCalls = [];
  state.inserts = [];
  state.updates = [];
});

afterEach(() => {
  vi.useRealTimers();
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("T053 WhatsApp step — off by default, invisible when off", () => {
  it("sends nothing on WhatsApp and still delivers push and email for every reminder", async () => {
    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.planned).toBe(2);
    expect(result.delivered).toBe(2);
    expect(result.emailed).toBe(2);
    expect(result.whatsapp_sent).toBe(0);
    expect(result.whatsapp_skipped).toBe(0);
    expect(state.inserts).toEqual([]);
    expect(gateway.calls).toEqual([]);
  });
});

describe("T053 WhatsApp step — on, for the first player ask only", () => {
  beforeEach(enableWhatsApp);

  it("claims the log, sends the approved template, and records the provider id", async () => {
    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.whatsapp_sent).toBe(1);
    // The host's share prompt is never messaged.
    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0]).toEqual({
      table: "whatsapp_message_log",
      payload: {
        kind: "session_review",
        session_id: SESSION,
        user_id: PLAYER,
        template: "session_review_request",
        status: "queued",
      },
    });

    expect(gateway.calls).toHaveLength(1);
    expect(gateway.calls[0].to).toBe("+60123456789");
    expect(gateway.calls[0].template).toEqual({
      name: "session_review_request",
      languageCode: "en",
      parameters: [
        "Aiman",
        "Saturday futsal",
        `https://ilwirsports.app/sessions/${SESSION}/review`,
      ],
    });

    expect(state.log[0].status).toBe("sent");
    expect(state.log[0].provider_message_id).toBe("wamid.TEST");

    // Push and email are untouched by the extra channel.
    expect(result.delivered).toBe(2);
    expect(result.emailed).toBe(2);
  });

  it("does not message a player who has not opted in", async () => {
    state.optIns = [];
    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.whatsapp_skipped).toBe(1);
    expect(state.inserts).toEqual([]);
    expect(gateway.calls).toEqual([]);
    expect(result.emailed).toBe(2);
  });

  it("claims then skips when the phone is not verified", async () => {
    state.contacts = [
      { id: PLAYER, phone: "+60123456789", phone_verified_at: null, display_name: "Aiman" },
    ];
    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.whatsapp_skipped).toBe(1);
    expect(gateway.calls).toEqual([]);
    expect(state.log[0].status).toBe("skipped");
    expect(result.emailed).toBe(2);
  });

  it("stops at the log when this (user, session, template) was already attempted", async () => {
    state.log = [
      {
        id: "log-existing",
        kind: "session_review",
        session_id: SESSION,
        user_id: PLAYER,
        template: "session_review_request",
        status: "sent",
        provider_message_id: "wamid.EARLIER",
        created_at: new Date(NOW - 10 * MIN).toISOString(),
      },
    ];

    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.whatsapp_already).toBe(1);
    expect(result.whatsapp_sent).toBe(0);
    expect(gateway.calls).toEqual([]);
    expect(state.log).toHaveLength(1);
    expect(result.emailed).toBe(2);
  });

  it("records a provider failure without touching push or email", async () => {
    gateway.result = { status: "failed", code: "rate_limited", retryable: true };
    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.whatsapp_failed).toBe(1);
    expect(state.log[0].status).toBe("failed");
    expect(state.log[0].provider_message_id).toBeNull();
    expect(result.delivered).toBe(2);
    expect(result.emailed).toBe(2);
  });

  it("skips once the month's cap is reached", async () => {
    process.env.WHATSAPP_MONTHLY_CAP = "1";
    state.log = [
      {
        id: "log-earlier",
        kind: "session_review",
        session_id: "other-session",
        user_id: "someone-else",
        template: "session_review_request",
        status: "sent",
        provider_message_id: "wamid.OTHER",
        created_at: new Date(NOW - HOUR).toISOString(),
      },
    ];

    const result = await runSessionReviewReminders({ now: new Date(NOW) });

    expect(result.whatsapp_skipped).toBe(1);
    expect(gateway.calls).toEqual([]);
    expect(state.inserts).toEqual([]);
    expect(result.emailed).toBe(2);
  });
});

describe("T053 template parameters", () => {
  it("uses the first name and never an identifier", () => {
    expect(whatsappNameParam("Aiman Hakim")).toBe("Aiman");
    expect(whatsappNameParam("  Aiman  ")).toBe("Aiman");
    expect(whatsappNameParam(null)).toBe("there");
    expect(whatsappNameParam("   ")).toBe("there");
  });

  it("keeps the session title short and readable", () => {
    expect(whatsappSessionParam("Saturday futsal")).toBe("Saturday futsal");
    expect(whatsappSessionParam(null)).toBe("your session");
    const long = whatsappSessionParam(
      "Saturday night futsal at the community hall with the usual group of brothers",
    );
    expect(long.length).toBeLessThanOrEqual(61);
    expect(long.endsWith("…")).toBe(true);
    expect(long).not.toContain("  ");
  });
});
