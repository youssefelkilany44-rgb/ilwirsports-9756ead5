// @vitest-environment node
/** R199 sender integration without contacting an email provider or real users. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  provider: vi.fn(),
  rpc: vi.fn(),
  inserts: [] as unknown[],
  participants: [{ user_id: "player-1", status: "joined", moderation_status: "active" }],
  profiles: [] as Array<Record<string, unknown>>,
  profileError: null as { message: string } | null,
  quiet: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: any) => async (args: any) => fn(args),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: h.rpc,
    from: (table: string) => {
      const q: any = {
        select: () => q,
        eq: () => q,
        in: () => Promise.resolve({ data: h.profiles, error: h.profileError }),
        then: (resolve: (arg: any) => void) =>
          Promise.resolve({
            data: table === "session_participants" ? h.participants : [],
            error: null,
          }).then(resolve),
        insert: async (data: unknown) => { h.inserts.push(data); return { error: null }; },
      };
      return q;
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "player@example.com" } }, error: null }) } },
  },
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: h.provider,
}));
vi.mock("@/lib/email-templates/registry", () => ({
  TEMPLATES: { "host-announcement": {}, "session-cancelled": {} },
}));
vi.mock("@/lib/quiet-hours", () => ({ isInQuietHours: h.quiet }));

import { sendSessionEmail, getSessionEmailQuota } from "@/lib/email/session-email.functions";

const SID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CTX = {
  userId: "host-1",
  supabase: {
    from: () => {
      const q: any = {
        select: () => q, eq: () => q,
        single: async () => ({
          data: { id: SID, host_id: "host-1", title: "Private Test" }, error: null,
        }),
      };
      return q;
    },
  },
};
const send = () => (sendSessionEmail as any)({
  context: CTX, data: { session_id: SID, template_name: "host-announcement", qa_mode: false },
});
const readQuota = () => (getSessionEmailQuota as any)({
  context: CTX, data: { session_id: SID },
});

beforeEach(() => {
  h.provider.mockReset().mockResolvedValue({ sent: true, messageId: "mock-only" });
  h.rpc.mockReset().mockResolvedValue({ data: { allowed: true, remaining: 1 }, error: null });
  h.inserts.length = 0;
  h.participants = [{ user_id: "player-1", status: "joined", moderation_status: "active" }];
  h.profiles = [{ id: "player-1", notif_minimal_mode: false, notif_sessions: true,
    notif_session_emails: true, notif_quiet_start: null, notif_quiet_end: null }];
  h.profileError = null;
  h.quiet.mockReset().mockReturnValue(false);
});

describe("Spec036 R199 sender must reserve before sending", () => {
  it("does not claim quota or email anyone if there are no recipients", async () => {
    h.participants = [];
    expect(await send()).toMatchObject({ ok: false, reason: "no_recipients" });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("fails closed when the quota migration/RPC is not available", async () => {
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: "rpc unavailable" } });
    expect(await send()).toMatchObject({ ok: false, reason: "quota_unavailable" });
    expect(h.provider).not.toHaveBeenCalled();
    expect(h.inserts).toHaveLength(0);
  });

  it("rejects a third claimed manual batch with no provider side effect", async () => {
    h.rpc.mockResolvedValueOnce({ data: { allowed: false, reason: "daily_cap_reached" }, error: null });
    expect(await send()).toMatchObject({ ok: false, reason: "daily_cap_reached" });
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("reserves unique server-owned batch before provider and preserves per-recipient idempotency", async () => {
    const events: string[] = [];
    h.rpc.mockImplementationOnce(async (_name: string, args: any) => {
      events.push("reserve");
      expect(args.p_session_id).toBe(SID);
      expect(args.p_host_id).toBe("host-1");
      expect(args.p_batch_key).toMatch(/^session:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa:host-announcement:[0-9a-f-]{36}$/);
      return { data: { allowed: true }, error: null };
    });
    h.provider.mockImplementationOnce(async ({ idempotencyKey }: any) => {
      events.push("send");
      expect(idempotencyKey).toMatch(/:[0-9a-f-]{36}:player-1$/);
      return { sent: true, messageId: "mock-only" };
    });
    const result = await send();
    expect(result).toMatchObject({ ok: true, sent: 1, failed: 0 });
    expect(events).toEqual(["reserve", "send"]);
    expect(h.inserts).toHaveLength(1);
    expect(result.batchKey).toContain(":host-announcement:");
  });

  it("three overlapping sends cannot exceed two DB-approved claims; identifiers remain distinct", async () => {
    let slot = 0;
    const keys = new Set<string>();
    h.rpc.mockImplementation(async (name: string, args: any) => {
      expect(name).toBe("reserve_session_host_email_slot");
      keys.add(args.p_batch_key);
      slot += 1;
      return { data: slot <= 2
        ? { allowed: true, reason: "reserved" }
        : { allowed: false, reason: "daily_cap_reached" }, error: null };
    });
    const res = await Promise.all([send(), send(), send()]);
    expect(res.filter((x) => x.ok)).toHaveLength(2);
    expect(res.filter((x) => x.reason === "daily_cap_reached")).toHaveLength(1);
    expect(keys.size).toBe(3);
    expect(h.provider).toHaveBeenCalledTimes(2);
  });

  it("quota read uses server-only deduping RPC and fails closed on provider error", async () => {
    h.rpc.mockResolvedValueOnce({
      data: { allowed: true, used: 1, remaining: 1, cap: 2 }, error: null,
    });
    expect(await readQuota()).toMatchObject({
      used: 1, remaining: 1, cap: 2, unavailable: false,
    });
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: "unavailable" } });
    expect(await readQuota()).toMatchObject({
      used: null, remaining: 0, cap: 2, unavailable: true,
    });
  });
});


describe("Spec036 R200: unknown recipient preferences are never permission to email", () => {
  it("database preference read failure blocks the whole send before reserving quota", async () => {
    h.profileError = { message: "private_preferences_database_unavailable" };
    const result = await send();
    expect(result).toMatchObject({ ok: false, reason: "recipient_preferences_unavailable" });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider).not.toHaveBeenCalled();
    expect(h.inserts).toHaveLength(0);
  });

  it("non-array or empty private preference result blocks before quota reservation", async () => {
    h.profiles = null as unknown as Array<Record<string, unknown>>;
    expect(await send()).toMatchObject({ ok: false, reason: "recipient_preferences_unavailable" });
    expect(h.rpc).not.toHaveBeenCalled();
    h.profiles = [];
    expect(await send()).toMatchObject({ ok: false, reason: "no_eligible_recipients" });
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("one missing private profile is audited and skipped; eligible participant can still receive", async () => {
    h.participants.push({ user_id: "player-2", status: "joined", moderation_status: "active" });
    const result = await send();
    expect(result).toMatchObject({ ok: true, sent: 1, skipped: 1, failed: 0 });
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.provider).toHaveBeenCalledTimes(1);
    expect(h.inserts).toHaveLength(1);
    const receipts = h.inserts[0] as Array<{ status: string; reason?: string; recipient_user_id: string }>;
    expect(receipts).toContainEqual(expect.objectContaining({
      recipient_user_id: "player-2", status: "skipped", reason: "preferences_unavailable",
    }));
    expect(receipts).toContainEqual(expect.objectContaining({
      recipient_user_id: "player-1", status: "sent",
    }));
  });

  it("missing required consent flag is not treated as true", async () => {
    h.profiles[0] = { id: "player-1", notif_minimal_mode: false, notif_sessions: true };
    const result = await send();
    expect(result).toMatchObject({ ok: true, sent: 0, skipped: 1 });
    expect(h.provider).not.toHaveBeenCalled();
    const receipts = h.inserts[0] as Array<{ status: string; reason: string }>;
    expect(receipts[0]).toMatchObject({ status: "skipped", reason: "preferences_unavailable" });
  });

  it("known opted-out, minimal-mode and quiet-hour settings still block delivery", async () => {
    h.profiles[0].notif_session_emails = false;
    expect(await send()).toMatchObject({ ok: true, sent: 0, skipped: 1 });
    expect((h.inserts[0] as Array<{ reason: string }>)[0].reason).toBe("user_opt_out");
    h.inserts.length = 0;

    h.profiles[0].notif_session_emails = true;
    h.profiles[0].notif_minimal_mode = true;
    expect(await send()).toMatchObject({ ok: true, sent: 0, skipped: 1 });
    expect((h.inserts[0] as Array<{ reason: string }>)[0].reason).toBe("minimal_mode");
    h.inserts.length = 0;

    h.profiles[0].notif_minimal_mode = false;
    h.quiet.mockReturnValue(true);
    expect(await send()).toMatchObject({ ok: true, sent: 0, skipped: 1 });
    expect((h.inserts[0] as Array<{ reason: string }>)[0].reason).toBe("quiet_hours");
    expect(h.provider).not.toHaveBeenCalled();
  });
});
