import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * A paid order must survive a failing side effect. It must not survive it
 * SILENTLY.
 *
 * Eight steps in the HitPay webhook — the sale notification, the customer
 * receipt, the guest account pipeline, Flex activation, entry confirmation,
 * participant notifications and both store_events writes — were each wrapped in
 * `catch { console.warn(...) }` and nothing else. The non-fatal part is right:
 * an email that throws must never roll back money that was taken. The invisible
 * part is not. On a Worker that console line is the only trace and it is gone by
 * morning, so a customer who never received a receipt and an owner who never
 * heard about a sale leave no record anywhere either of them can look.
 *
 * Each one now writes a payment_audit_logs row as well.
 */

const webhook = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
const statements = webhook
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n")
  .filter((line) => !line.trim().startsWith("//"))
  .join("\n");

const STEPS = [
  "store_events_paid",
  "admin_sale_notify",
  "guest_account_and_receipt_email",
  "member_receipt_email",
  "flex_activation",
  "entry_confirmation",
  "participant_notify",
  "store_events_failed",
];

describe("every non-fatal webhook step leaves a record", () => {
  it("reports each step by name", () => {
    for (const step of STEPS) {
      expect(statements, `${step} still fails silently`).toContain(
        `reportNonFatal("${step}"`,
      );
    }
  });

  it("writes to payment_audit_logs, not only to the console", () => {
    const helper = statements.slice(
      statements.indexOf("async function reportNonFatal"),
      statements.indexOf("async function reportNonFatal") + 600,
    );
    expect(helper).toContain("console.warn");
    expect(helper).toContain("logAudit(");
    expect(helper).toContain("webhook_step_failed:");
    // The order id is what makes the row actionable.
    expect(helper).toContain("orderId");
  });

  it("mirrors the row into the webhook ledger, because the audit table rejects commerce rows", () => {
    // payment_audit_logs.payment_id is NOT NULL with an FK to
    // participant_payments and actor_id is NOT NULL. A commerce webhook has a
    // HitPay payment_request_id (not a participant_payments id) and no actor,
    // so every one of those audit inserts fails in production and the step
    // would be console-only. The mirror keeps the paid order's side-effect
    // failures queryable in webhook-logs next to the delivery that paid it.
    const mirror = statements.slice(
      statements.indexOf("async function reportNonFatal"),
      statements.indexOf("async function reportNonFatal") + 1600,
    );
    expect(mirror).toContain("logEvent({");
    expect(mirror).toContain("step_failed:${step}");
    // Best-effort like every other recorder: a failing mirror must not break
    // the paid order it is only describing.
    expect(mirror).not.toContain("logEvent(row, true)");
  });

  it("still lets the paid order stand when a side effect throws", () => {
    // NEGATIVE CONTROL for the change: making failures visible must not have
    // made them fatal. Every reported step is inside a catch.
    for (const step of STEPS) {
      const at = statements.indexOf(`reportNonFatal("${step}"`);
      const before = statements.slice(Math.max(0, at - 400), at);
      expect(before, `${step} must still be inside a catch`).toMatch(/catch\s*\(/);
    }
    expect(statements).not.toMatch(/reportNonFatal\([^)]*\)[\s;]*throw/);
  });

  it("truncates the reason so a huge provider error cannot break the audit insert", () => {
    expect(statements).toContain(".slice(0, 500)");
  });

  it("leaves the recorders themselves console-only, which is correct", () => {
    // logEvent and the audit writer are the recorders. If THEY fail there is
    // nowhere left to record it, and retrying inside them would recurse.
    //
    // logAudit used to be defined in this route file and is now an alias for
    // the shared `logPaymentAudit`, so the membership cancel path and this
    // webhook write the same table through the same function. The rule did not
    // change — only where the second recorder lives.
    const logEvent = statements.slice(
      statements.indexOf("async function logEvent"),
      statements.indexOf("const logAudit"),
    );
    expect(logEvent).toContain("console.warn");
    expect(logEvent).not.toContain("reportNonFatal");

    const shared = readFileSync("src/lib/payment-audit.server.ts", "utf8");
    const writer = shared.slice(
      shared.indexOf("export async function logPaymentAudit"),
      shared.indexOf("export async function reportNonFatalPaymentStep"),
    );
    expect(writer).toContain("console.warn");
    expect(writer).not.toContain("reportNonFatalPaymentStep");
  });
});
