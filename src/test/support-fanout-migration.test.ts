/**
 * Spec 014 T-014-043 / T-014-044 / T-014-045 — support fan-out source-shape gate.
 *
 * Per the repo convention (ilwir-codebase-workflow): DB/RLS behaviour cannot run
 * in this environment, so the established pattern is a Vitest file that
 * readFileSync's the real migration text and asserts exact strings. These prove
 * the SHAPE of the repair, never live DB behaviour — the live half is
 * BLOCKED(OG-206) and is labelled as such in the evidence.
 *
 * The three defects this pins (all present in 20260519174227 before the repair):
 *   1. raw body in the preview      -> `left(NEW.body, 140)`
 *   2. no preference ladder         -> direct INSERT into notifications
 *   3. user deep link not threaded  -> static '/settings/support/contact'
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const ORIGINAL = readFileSync(
  "supabase/migrations/20260519174227_b8f1e809-872a-47f7-b5ee-84fd74686655.sql",
  "utf8",
);
const REPAIR = readFileSync(
  "supabase/migrations/20260921090000_support_notification_fanout_repair.sql",
  "utf8",
);

describe("the original defects are real (proven from the old migration)", () => {
  it("DEFECT 1: the old trigger wrote raw body into the notification", () => {
    expect(ORIGINAL).toContain("left(NEW.body, 140)");
  });

  it("DEFECT 2: the old trigger bypassed enqueue_notification entirely", () => {
    expect(ORIGINAL).not.toContain("enqueue_notification");
    expect(ORIGINAL).toMatch(/INSERT INTO public\.notifications/);
  });

  it("DEFECT 3: the old user deep link carried no thread id", () => {
    expect(ORIGINAL).toContain("'/settings/support/contact');");
    expect(ORIGINAL).not.toMatch(/settings\/support\/contact\?thread=/);
  });
});

describe("T-014-045: the repair removes the raw body from every preview", () => {
  it("the repaired trigger no longer slices the body", () => {
    // Scope to the trigger function body, not the whole file.
    const fn = REPAIR.slice(REPAIR.indexOf("FUNCTION public.support_after_message()"));
    expect(fn).not.toContain("left(NEW.body");
  });

  it("previews come from the allow-list helper", () => {
    expect(REPAIR).toContain("public.support_notification_preview(NEW.body");
  });

  it("NEGATIVE CONTROL: the redaction predicate matches credentials", () => {
    // The SQL regexes, asserted literally so a silent edit is caught.
    expect(REPAIR).toMatch(/_body ~ '\\m\\d\{6\}\\M'/);
    expect(REPAIR).toMatch(/_body ~ '\\m\\d\{13,19\}\\M'/);
    expect(REPAIR).toMatch(/cvv\|cvc\|otp\|pin\|password\|passcode/);
  });

  it("NEGATIVE CONTROL: the preview returns a fixed string, never the body", () => {
    const fn = REPAIR.slice(
      REPAIR.indexOf("FUNCTION public.support_notification_preview"),
      REPAIR.indexOf("FUNCTION public.support_after_message()"),
    );
    // No interpolation of the body into the returned text.
    expect(fn).not.toMatch(/RETURN[^;]*\|\|\s*_body/);
    expect(fn).toContain("open in app");
  });
});

describe("T-014-043: the preference ladder is applied", () => {
  it("both branches go through enqueue_notification", () => {
    const fn = REPAIR.slice(REPAIR.indexOf("FUNCTION public.support_after_message()"));
    const calls = fn.match(/public\.enqueue_notification\(/g) ?? [];
    expect(calls.length).toBe(2); // admin branch + user branch
  });

  it("the trigger no longer inserts into notifications directly", () => {
    const fn = REPAIR.slice(REPAIR.indexOf("FUNCTION public.support_after_message()"));
    expect(fn).not.toMatch(/INSERT INTO public\.notifications/);
  });

  it("a first-class support category exists (mutable without muting system)", () => {
    expect(REPAIR).toMatch(/ADD VALUE IF NOT EXISTS 'support'/);
  });

  it("dedupe keys are stable per message (retry delivers once)", () => {
    expect(REPAIR).toContain("'support_msg:' || NEW.id::text");
    expect(REPAIR).toContain("'support_reply:' || NEW.id::text");
  });
});

describe("T-014-043: deep links open the EXACT thread", () => {
  it("admin deep link carries the thread id", () => {
    expect(REPAIR).toContain("'/admin/support/' || NEW.thread_id::text");
  });

  it("user deep link carries the thread id (was static before)", () => {
    expect(REPAIR).toContain("'/settings/support/contact?thread=' || NEW.thread_id::text");
  });

  it("the thread id also rides in metadata for client routing", () => {
    expect(REPAIR).toMatch(/jsonb_build_object\('thread_id', NEW\.thread_id/);
  });
});

describe("safety invariants the repair must not break", () => {
  it("unread counters still increment on both sides", () => {
    expect(REPAIR).toContain("admin_unread_count = admin_unread_count + 1");
    expect(REPAIR).toContain("user_unread_count = user_unread_count + 1");
  });

  it("SECURITY DEFINER with a pinned search_path", () => {
    const fn = REPAIR.slice(REPAIR.indexOf("FUNCTION public.support_after_message()"));
    expect(fn).toContain("SECURITY DEFINER");
    expect(fn).toContain("SET search_path = public");
  });

  it("NEGATIVE CONTROL: admins are not notified of their own messages", () => {
    expect(REPAIR).toContain("ur.user_id <> NEW.sender_id");
  });

  it("the trigger is re-created on the same table (no second system)", () => {
    expect(REPAIR).toContain("DROP TRIGGER IF EXISTS support_after_message_trg");
    expect(REPAIR).toContain("AFTER INSERT ON public.support_messages");
  });

  it("the migration is forward-only (no DROP TABLE / DELETE / TRUNCATE)", () => {
    expect(REPAIR).not.toMatch(/DROP TABLE|TRUNCATE|DELETE FROM/i);
  });
});
