// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  HOST_COMPOSER_TEMPLATES, SYSTEM_EVENT_TEMPLATES,
  hostComposerMaySend, hostRetryMaySend, sameCanonicalRecipient,
} from "@/lib/email/session-host-email-policy";

const h = vi.hoisted(() => ({
  provider: vi.fn(),
  adminFrom: vi.fn(),
  original: null as Record<string, unknown> | null,
  latestProvider: "sent" as string | null,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (handler: any) => async (args: any) => handler(args),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: h.adminFrom,
    auth: { admin: { getUserById: async () => ({ data: { user: null }, error: null }) } },
  },
}));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: h.provider }));
vi.mock("@/lib/email-templates/registry", () => ({
  TEMPLATES: Object.fromEntries([
    "session-prep", "session-arrival", "check-in-open", "session-thank-you",
    "host-announcement", "ramadan-adjustment", "session-cancelled",
    "session-rescheduled", "venue-update", "weather-alert",
  ].map(name => [name, {}])),
}));
vi.mock("@/lib/quiet-hours", () => ({ isInQuietHours: () => false }));

import { sendSessionEmail, resendSessionEmail } from "@/lib/email/session-email.functions";

const SID = "55555555-5555-4555-8555-555555555555";
const BATCH = "session:" + SID + ":host-announcement:29990000";
const context = {
  userId: "host-1",
  supabase: {
    from: (_table: string) => {
      const q: any = {
        select: () => q, eq: () => q,
        single: async () => ({ data: { id: SID, host_id: "host-1", title: "Team Match" }, error: null }),
      };
      return q;
    },
  },
};
const invoke = (handler: unknown, data: unknown, ctx = context): Promise<any> =>
  (handler as (v: unknown) => Promise<unknown>)({ data, context: ctx });

beforeEach(() => {
  h.provider.mockReset();
  h.adminFrom.mockReset();
  h.original = null;
  h.latestProvider = "sent";
  h.adminFrom.mockImplementation((table: string) => {
    const b: any = {
      select: () => b, eq: () => b, like: () => b, order: () => b, limit: () => b,
      maybeSingle: async () => ({ data: table === "session_email_dispatches"
        ? h.original : { status: h.latestProvider }, error: null }),
    };
    return b;
  });
});

describe("Spec036 R197 host-composer critical notice abuse resistance", () => {
  it("disallows all four event-critical templates as host-selected messages", () => {
    expect(HOST_COMPOSER_TEMPLATES).toHaveLength(6);
    for (const name of SYSTEM_EVENT_TEMPLATES) {
      expect(hostComposerMaySend(name)).toBe(false);
      expect(hostRetryMaySend(name, "failed", "failed")).toBe(false);
    }
    for (const name of HOST_COMPOSER_TEMPLATES) expect(hostComposerMaySend(name)).toBe(true);
    expect(new Set(HOST_COMPOSER_TEMPLATES).size).toBe(6);
  });

  it("rejects forged host critical notices BEFORE any database/provider side effect", async () => {
    for (const name of SYSTEM_EVENT_TEMPLATES) {
      await expect(invoke(sendSessionEmail, { session_id: SID, template_name: name }))
        .rejects.toThrow("Template not allowed");
    }
    expect(h.adminFrom).not.toHaveBeenCalled();
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("rejects wildcard and cross-session retry batch keys before lookup", async () => {
    const base = { session_id: SID, recipient_email: "player@example.com" };
    for (const key of ["session:%", BATCH + "%", "session:11111111-1111-4111-8111-111111111111:host-announcement:29990000"]) {
      const value = await invoke(resendSessionEmail, { ...base, batch_key: key });
      expect(value).toMatchObject({ ok: false, reason: "batch_not_authorized" });
    }
    expect(h.adminFrom).not.toHaveBeenCalled();
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("accepts the R199 UUID batch format for a real original row without weakening retry rules", async () => {
    const uuidBatch = "session:" + SID + ":host-announcement:00000000-0000-4000-8000-000000000011";
    h.original = {
      template_name: "host-announcement", status: "sent",
      idempotency_key: uuidBatch + ":u1", recipient_user_id: "u1",
      recipient_email: "player@example.com", message_id: "msg1",
    };
    const result = await invoke(resendSessionEmail, {
      session_id: SID, batch_key: uuidBatch, recipient_email: "player@example.com",
    });
    expect(result).toEqual({ ok: false, reason: "retry_not_permitted" });
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("cannot replay old critical notice via host retry even if an old row exists", async () => {
    h.original = {
      template_name: "session-cancelled", status: "failed",
      idempotency_key: BATCH + ":u1", recipient_user_id: "u1",
      recipient_email: "player@example.com",
    };
    const result = await invoke(resendSessionEmail, {
      session_id: SID, batch_key: BATCH, recipient_email: "player@example.com",
    });
    expect(result).toEqual({ ok: false, reason: "system_event_only" });
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("does not retry a delivered or still-queued message without explicit provider failure", async () => {
    h.original = {
      template_name: "host-announcement", status: "sent",
      idempotency_key: BATCH + ":u1", recipient_user_id: "u1",
      recipient_email: "player@example.com", message_id: "msg1",
    };
    const result = await invoke(resendSessionEmail, {
      session_id: SID, batch_key: BATCH, recipient_email: "player@example.com",
    });
    expect(result).toEqual({ ok: false, reason: "retry_not_permitted" });
    expect(h.provider).not.toHaveBeenCalled();
  });

  it("only permits truly failed noncritical retries and exact case-insensitive recipients", () => {
    expect(hostRetryMaySend("host-announcement", "failed")).toBe(true);
    expect(hostRetryMaySend("host-announcement", "sent", "dlq")).toBe(true);
    expect(hostRetryMaySend("host-announcement", "sent", "failed")).toBe(true);
    for (const state of ["delivered", "sent", "skipped", "suppressed", "bounced"]) {
      expect(hostRetryMaySend("host-announcement", state, "sent")).toBe(false);
    }
    expect(sameCanonicalRecipient(" USER@EXAMPLE.COM ", "user@example.com")).toBe(true);
    expect(sameCanonicalRecipient("other@example.com", "user@example.com")).toBe(false);
  });

  it("keeps client choices in sync with the server and blocks re-enabling emergency UI cards", () => {
    const ui = readFileSync("src/components/sessions/EmailParticipantsSheet.tsx", "utf8");
    const source = readFileSync("src/lib/email/session-email.functions.ts", "utf8");
    for (const template of HOST_COMPOSER_TEMPLATES) expect(ui).toContain('name: "' + template + '"');
    for (const name of SYSTEM_EVENT_TEMPLATES) expect(ui).not.toContain('name: "' + name + '"');
    expect(source).toContain("hostComposerMaySend(data.template_name)");
    expect(source).toContain('eq("recipient_email", canonicalRecipient)');
    expect(source).toContain('"reserve_session_host_email_slot" as any');
    expect(source).toContain('"read_session_host_email_quota" as any');
    expect(source).not.toContain('const minuteBucket =');
    expect(source).toContain("qaOnly: orig.is_test === true");
    expect(source).toContain('from("session_participants")');
    expect(source).toContain('from("profiles_private")');
  });
});
