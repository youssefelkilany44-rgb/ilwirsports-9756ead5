import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * A paid order must survive a failing side effect. It must not survive it
 * SILENTLY.
 *
 * Eight steps in the HitPay webhook — the sale notification, the customer
 * receipt, the guest account pipeline, competition entitlement (ex-Flex
 * activation + ex-entry confirmation, now one server-binding helper),
 * participant notifications and both store_events writes — were each wrapped in
 * `catch { console.warn(...) }` and nothing else. The non-fatal part is right:
 * an email that throws must never roll back money that was taken. The invisible
 * part is not. On a Worker that console line is the only trace and it is gone by
 * morning, so a customer who never received a receipt and an owner who never
 * heard about a sale leave no record anywhere either of them can look.
 *
 * Each one now writes a payment_audit_logs row as well.
 *
 * P1-1 note: `flex_activation` and `entry_confirmation` no longer exist as
 * steps — the notes-parsed fulfilment they reported on was the forged-notes
 * authority bug. Both are replaced by `competition_binding_claim` (claim RPC
 * failed; non-fatal, order stands) and `competition_entitlement` (effect
 * failed; reported, then THROWN so the caller 500s, releases the dedupe
 * claim, and HitPay retries to convergence — RISK-A). The throw-after-report
 * for that one step is intentional and pinned below.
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
  "competition_binding_claim",
  "competition_entitlement",
  "participant_notify",
  "store_events_failed",
];

// Steps that must NEVER fail the paid order (reported, order stands).
const NON_FATAL_STEPS = STEPS.filter((s) => s !== "competition_entitlement");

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
    // made them fatal. Every reported step is inside a catch — except the two
    // competition steps, which live inside the fulfilCompetitionEntitlement
    // helper whose invocations are both try/caught at the call sites.
    for (const step of NON_FATAL_STEPS.filter(
      (s) => s !== "competition_binding_claim",
    )) {
      const at = statements.indexOf(`reportNonFatal("${step}"`);
      const before = statements.slice(Math.max(0, at - 400), at);
      expect(before, `${step} must still be inside a catch`).toMatch(/catch\s*\(/);
    }
    // competition_binding_claim: the claim-RPC failure returns skipped/failed
    // without throwing, and both helper invocations sit inside try blocks.
    const helperStart = statements.indexOf("fulfilCompetitionEntitlement");
    const claimAt = statements.indexOf(`reportNonFatal("competition_binding_claim"`);
    expect(claimAt).toBeGreaterThan(helperStart);
    for (const callSite of [
      "await fulfilCompetitionEntitlement(orderId, order);",
      "await fulfilCompetitionEntitlement(orderId, alreadyFulfilledOrderRow);",
    ]) {
      const at = statements.indexOf(callSite);
      expect(at, `${callSite} must exist`).toBeGreaterThan(-1);
      const before = statements.slice(Math.max(0, at - 400), at);
      expect(before, `${callSite} must be try/caught`).toMatch(/try\s*\{/);
    }
    // All steps but one are non-fatal: no report-then-throw.
    for (const step of NON_FATAL_STEPS) {
      const at = statements.indexOf(`reportNonFatal("${step}"`);
      const after = statements.slice(at, at + 400);
      expect(after, `${step} must not throw after reporting`).not.toMatch(
        /reportNonFatal\("[a-z_]+"[^)]*\)[\s\S]{0,120}?throw/,
      );
    }
  });

  it("competition_entitlement is the intentional fatal step: reported, then thrown for retry", () => {
    // RISK-A convergence requires the 500 + dedupe-release + HitPay retry.
    // Swallowing an entitlement effect failure here would strand the customer
    // as paid-but-unfulfilled forever. The report MUST precede the throw so
    // the retry is a visible, converging redelivery — never silent.
    const at = statements.indexOf(`reportNonFatal("competition_entitlement"`);
    expect(at).toBeGreaterThan(-1);
    const after = statements.slice(at, at + 400);
    expect(after).toMatch(/reportNonFatal\("competition_entitlement"[^)]*\)[\s\S]{0,120}?throw/);
    // And the caller converts the throw into 500 + claim release.
    expect(statements).toContain("Competition entitlement not fulfilled");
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
