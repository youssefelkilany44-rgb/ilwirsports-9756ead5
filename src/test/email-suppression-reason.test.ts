/**
 * C-MAIL — a suppressed send must say WHY in the operator log.
 *
 * The defect this guards: `sendTemplateEmail` already returns
 * `{ sent: false, reason: 'recipient_suppressed' }`, but the dispatcher wrote
 * `status = 'suppressed'` with no reason at all. An operator looking at
 * `email_send_log` could not tell a suppressed recipient from any other
 * non-send, so a real deliverability problem stayed invisible.
 *
 * These tests execute the real dispatcher with a fake provider and a fake
 * `email_send_log` insert — a source-text assertion would not prove the row.
 * The persisted reason must be a bounded allow-listed code: never raw provider
 * text, an address, a body or a token.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sendTemplateEmail: vi.fn(),
  insert: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({ insert: mocks.insert }) },
}));
vi.mock("@/lib/email-templates/send-email", () => ({
  sendTemplateEmail: mocks.sendTemplateEmail,
}));
vi.mock("@/lib/email-templates/registry", () => ({
  TEMPLATES: {
    "order-receipt": { name: "order-receipt", to: null, subject: "Receipt" },
  },
}));
vi.mock("@/lib/email/router", () => ({
  assertRouting: () => undefined,
  fromAddressFor: () => "no-reply@updates.ilwirsports.app",
  categoryFor: () => "transactional",
}));
vi.mock("@/lib/product-urls", () => ({ isValidProductUrl: () => true }));

import { sendTransactionalEmailServer } from "@/lib/email/send.server";

const RECIPIENT = "customer@example.com";

function logRows() {
  return mocks.insert.mock.calls.map((call) => call[0]);
}

beforeEach(() => {
  mocks.insert.mockReset().mockResolvedValue({ error: null });
  mocks.sendTemplateEmail.mockReset().mockResolvedValue({ sent: true });
});

describe("C-MAIL — the suppression reason is persisted, never discarded", () => {
  it("writes suppressed status WITH the allow-listed reason", async () => {
    mocks.sendTemplateEmail.mockResolvedValue({ sent: false, reason: "recipient_suppressed" });

    const result = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: RECIPIENT,
    });

    const row = logRows().find((r) => r.status === "suppressed");
    expect(row).toBeDefined();
    expect(row?.error_message).toBe("recipient_suppressed");
    expect(row?.recipient_email).toBe(RECIPIENT);
    // The external return contract is unchanged for existing consumers.
    expect(result).toEqual({ sent: false, reason: "suppressed" });
  });

  it("does not copy an arbitrary provider reason into the log (negative control)", async () => {
    mocks.sendTemplateEmail.mockResolvedValue({
      sent: false,
      reason: "bounce: 550 user unknown at customer@example.com body=<secret>",
    });

    await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: RECIPIENT,
    });

    const row = logRows().find((r) => r.status === "suppressed");
    expect(row).toBeDefined();
    // Bounded allow-list: an unrecognised reason becomes a fixed code, so no
    // address, body or provider text can reach the REASON field.
    expect(row?.error_message).toBe("recipient_suppressed_unspecified");
    expect(row?.error_message).not.toContain("customer@example.com");
    expect(row?.error_message).not.toContain("<secret>");
    expect(row?.error_message).not.toContain("550");
    // The reason never leaks into any other field of the row either.
    const { recipient_email, ...reasonBearing } = row as Record<string, unknown>;
    expect(recipient_email).toBe(RECIPIENT);
    expect(JSON.stringify(reasonBearing)).not.toContain("customer@example.com");
    expect(JSON.stringify(reasonBearing)).not.toContain("<secret>");
  });

  it("a successful send writes sent with no suppression reason", async () => {
    await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: RECIPIENT,
    });

    const rows = logRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("sent");
    expect(rows[0].error_message).toBeUndefined();
  });

  it("a provider failure stays failed and keeps its bounded error message", async () => {
    mocks.sendTemplateEmail.mockRejectedValue(new Error("resend 503"));

    const result = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: RECIPIENT,
    });

    const row = logRows().find((r) => r.status === "failed");
    expect(row).toBeDefined();
    expect(row?.error_message).toBe("resend 503");
    expect(logRows().some((r) => r.status === "suppressed")).toBe(false);
    expect(result).toMatchObject({ sent: false });
    expect(String((result as { reason: string }).reason)).toContain("send_failed");
  });

  it("still makes exactly one bounded retry on the documented 409 run_failed", async () => {
    mocks.sendTemplateEmail
      .mockRejectedValueOnce(new Error("409 run_failed: this email send already failed"))
      .mockResolvedValueOnce({ sent: true });

    const result = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: RECIPIENT,
    });

    expect(mocks.sendTemplateEmail).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ sent: true });
    const secondKey = mocks.sendTemplateEmail.mock.calls[1][2]?.idempotencyKey;
    expect(secondKey).toMatch(/^.+:r[a-z0-9]+$/);
  });

  it("a suppressed send is never retried and never clears anything", async () => {
    mocks.sendTemplateEmail.mockResolvedValue({ sent: false, reason: "recipient_suppressed" });

    await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: RECIPIENT,
    });

    // Exactly one provider call: suppression is terminal for this attempt.
    expect(mocks.sendTemplateEmail).toHaveBeenCalledTimes(1);
    // Only an email_send_log row is written — no suppression-list mutation.
    expect(logRows().every((r) => r.status === "suppressed")).toBe(true);
  });

  it("keeps the QA recipient guard ahead of any send", async () => {
    process.env.ILWIR_QA_EMAIL_DOMAINS = "qa.ilwirsports.app";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await sendTransactionalEmailServer({
        templateName: "order-receipt",
        recipientEmail: "someone@real-customer.example",
        qaOnly: true,
      });
      expect(result).toEqual({ sent: false, reason: "qa_inbox_guard" });
      expect(mocks.sendTemplateEmail).not.toHaveBeenCalled();
      expect(logRows().some((r) => r.status === "suppressed")).toBe(false);
    } finally {
      errorSpy.mockRestore();
      delete process.env.ILWIR_QA_EMAIL_DOMAINS;
    }
  });
});
