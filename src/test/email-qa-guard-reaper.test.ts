/**
 * 012-T034 email pipeline repair — QA test-inbox guard + stale-pending reaper.
 *
 * Negative controls demanded by the task:
 * - a QA send must not reach a real inbox (fail-closed, audited block);
 * - a retried send must not double-deliver (provider idempotency key);
 * - stale provider-confirmation rows must surface an admin alert rather than
 *   sit in "queued" forever.
 */
import { describe, expect, it } from "vitest";
import { qaRecipientAllowed } from "@/lib/email/send.server";
import { pickStaleDispatchIds as pickStale } from "@/lib/admin/email-failures.functions";
import { retryIdempotencyKey } from "@/lib/email/session-email.functions";

describe("012-T034 QA test-inbox guard", () => {
  it("refuses every recipient when no QA domains are configured (fail-closed)", () => {
    delete process.env.ILWIR_QA_EMAIL_DOMAINS;
    expect(qaRecipientAllowed("qa@example.com").allowed).toBe(false);
    expect(qaRecipientAllowed("qa@mailinator.com").allowed).toBe(false);
  });

  it("allows only the configured QA domains", () => {
    process.env.ILWIR_QA_EMAIL_DOMAINS = "mailinator.com, qa.ilwirsports.app";
    expect(qaRecipientAllowed("QA@Mailinator.com").allowed).toBe(true);
    expect(qaRecipientAllowed("tester@qa.ilwirsports.app").allowed).toBe(true);
    expect(qaRecipientAllowed("buyer@gmail.com").allowed).toBe(false);
    expect(qaRecipientAllowed("buyer@gmail.com").domain).toBe("gmail.com");
    delete process.env.ILWIR_QA_EMAIL_DOMAINS;
  });

  it("rejects unparseable recipients", () => {
    process.env.ILWIR_QA_EMAIL_DOMAINS = "mailinator.com";
    expect(qaRecipientAllowed("not-an-email").allowed).toBe(false);
    expect(qaRecipientAllowed(null).allowed).toBe(false);
    delete process.env.ILWIR_QA_EMAIL_DOMAINS;
  });
});

describe("012-T034 retry idempotency-key reuse", () => {
  it("reuses the original key so a timed-out-but-delivered send cannot double-deliver", () => {
    const original = "session:abc:prep:29000000:user-1";
    expect(retryIdempotencyKey(original, "session:abc:prep:29000000", "user-1")).toBe(original);
  });

  it("falls back to a rotated key only when the original row predates keyed dispatches", () => {
    const key = retryIdempotencyKey(null, "session:abc:prep:29000000", "user-1");
    expect(key.startsWith("session:abc:prep:29000000:retry:")).toBe(true);
    expect(key.endsWith(":user-1")).toBe(true);
  });
});
describe("012-T034 stale-pending reaper core", () => {
  const OLD = "2026-01-01T00:00:00.000Z";
  const NEW = new Date(Date.now() - 60_000).toISOString();
  const CUTOFF = "2026-06-01T00:00:00.000Z";

  it("flags old unconfirmed rows and ignores the rest", () => {
    const stale = pickStale(
      [
        { id: "a", message_id: "m1", created_at: OLD },
        { id: "b", message_id: "m2", created_at: OLD },
        { id: "c", message_id: null, created_at: OLD },
        { id: "d", message_id: "m3", created_at: NEW },
      ],
      new Set(["m2"]),
      CUTOFF,
    );
    expect(stale.map((s) => s.id)).toEqual(["a"]);
  });

  it("returns empty when everything is confirmed", () => {
    expect(
      pickStale(
        [{ id: "a", message_id: "m1", created_at: OLD }],
        new Set(["m1"]),
        CUTOFF,
      ),
    ).toEqual([]);
  });
});
