/**
 * DEF-03 — notification bell/emitter source contract.
 *
 * Canonical contract (repository-grounded, not aspirational):
 *  - Durable storage is EXACTLY two tables: `notification_history` (push leg,
 *    unread when opened_at IS NULL) and `notifications` (in-app leg, unread
 *    when read_at IS NULL).
 *  - The TopBar bell (useUnreadNotifications), the /notifications center, and
 *    the shared user realtime hub ALL read the same two tables with the same
 *    unread predicates. There is no third bell source.
 *  - Emitters persist via enqueue_notification RPC, notifyUsers (durable
 *    history rows + dedupe partial index), create_notification RPC, or a
 *    direct canonical-table insert — always scoped to user_id.
 *  - decidePayment repeats of the SAME decision are a cross-leg no-op
 *    (early return before update/audit/in-app/push), so host double-taps and
 *    retried requests cannot duplicate the bell row. A CHANGED decision still
 *    flows through every leg.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const src = (p: string) => readFileSync(join(root, p), "utf8");

describe("DEF-03 notification source contract", () => {
  it("bell hook reads both canonical tables with the canonical unread predicates", () => {
    const hook = src("hooks/use-unread-notifications.ts");
    expect(hook).toContain('from("notification_history")');
    expect(hook).toContain('from("notifications")');
    expect(hook).toContain('.is("opened_at", null)');
    expect(hook).toContain('.is("read_at", null)');
    expect(hook).toContain('.eq("user_id", userId)');
  });

  it("notification center reads the same two tables and clears both on visit", () => {
    const center = src("routes/notifications.tsx");
    expect(center).toContain('from("notification_history")');
    expect(center).toContain('from("notifications")');
    // Visiting the center stamps opened_at AND read_at — the bell clears.
    expect(center).toContain("opened_at");
    expect(center).toContain("read_at");
  });

  it("realtime hub subscribes to both canonical tables scoped to the user", () => {
    const hub = src("integrations/supabase/user-realtime-hub.ts");
    expect(hub).toContain('table: "notifications"');
    expect(hub).toContain('table: "notification_history"');
    expect(hub).toContain("user_id=eq.");
  });

  it("TopBar bell renders from the canonical hook (no parallel badge source)", () => {
    const topbar = src("components/layout/TopBar.tsx");
    expect(topbar).toContain("useUnreadNotifications");
  });

  it("no third persistence source feeds the bell", () => {
    const hook = src("hooks/use-unread-notifications.ts");
    // Only the two canonical tables may appear as .from( sources.
    const froms = [...hook.matchAll(/\.from\("([^"]+)"\)/g)].map((m) => m[1]);
    expect(froms.length).toBeGreaterThan(0);
    for (const t of froms) {
      expect(["notification_history", "notifications"]).toContain(t);
    }
  });

  it("decidePayment short-circuits a repeated decision before any write leg", () => {
    const flow = src("lib/payments-flow.functions.ts");
    const guardIdx = flow.indexOf("previousStatus === data.decision");
    expect(guardIdx).toBeGreaterThan(-1);
    expect(flow.slice(guardIdx, guardIdx + 200)).toContain("deduped");
    // The guard must sit before the state update, the audit insert, the
    // in-app insert and the notifyUsers fan-out.
    const updateIdx = flow.indexOf(".from(\"participant_payments\")", guardIdx);
    const auditIdx = flow.indexOf("payment_audit_logs", guardIdx);
    const inappIdx = flow.indexOf('type: `payment_${data.decision}`', guardIdx);
    const fanoutIdx = flow.indexOf("participant_payment:${data.payment_id}", guardIdx);
    for (const [name, idx] of Object.entries({ updateIdx, auditIdx, inappIdx, fanoutIdx })) {
      expect(idx, `${name} must come after the idempotency guard`).toBeGreaterThan(guardIdx);
    }
  });

  it("payment decision push leg carries a stable dedupe key (retry collapse)", () => {
    const flow = src("lib/payments-flow.functions.ts");
    expect(flow).toContain("dedupeKey: `participant_payment:${data.payment_id}:${data.decision}`");
  });

  it("payment message push leg dedupes on the message row id", () => {
    const flow = src("lib/payments-flow.functions.ts");
    expect(flow).toContain("payment_message:${(row as any)?.id ?? data.session_id}");
  });

  it("support fan-out goes through the canonical enqueue path with stable dedupe keys", () => {
    const mig = readFileSync(
      join(root, "..", "supabase", "migrations", "20260921090000_support_notification_fanout_repair.sql"),
      "utf8",
    );
    expect(mig).toContain("public.enqueue_notification(");
    expect(mig).toContain("support_msg:");
    expect(mig).toContain("support_reply:");
  });
});
