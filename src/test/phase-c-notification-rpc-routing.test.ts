// Phase C (R5, R7) — bell rows for another user, and the payment-message report upsert.
// Premise, proven from the shipped migrations: `notifications` has no client INSERT
// policy, and `create_notification` is service-role only, so a caller's own client
// can never write a bell row for someone else. The call sites must route through
// the service-role helper. This file pins that routing and the R7 upsert.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { isMissingRpc } from "../lib/payment-rpc";

const ROOT = join(__dirname, "../..");
const LIB = join(ROOT, "src", "lib");
const MIG = join(ROOT, "supabase", "migrations");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

/** The bell-row call sites R5 covers (grep-verified list in phase-c-review.md). */
const SITES = [
  "src/lib/payments-flow.functions.ts",
  "src/lib/host-ops.functions.ts",
  "src/lib/leagues.functions.ts",
  "src/lib/tournament-registrations.functions.ts",
  "src/lib/tournaments.functions.ts",
  "src/lib/verification.functions.ts",
  "src/lib/sessions.functions.ts",
  "src/lib/attendance.functions.ts",
  "src/lib/profile.functions.ts",
];

describe("the premise: client writes to notifications are refused by the shipped SQL", () => {
  it("create_notification is in the service-role-only list and revoked from authenticated", () => {
    const sql = readFileSync(join(MIG, "20260608172613_54e88fbb-6b59-47d1-98fd-b846646bf735.sql"), "utf8");
    const block = sql.slice(sql.indexOf("service_only text[] := ARRAY["), sql.indexOf("];", sql.indexOf("service_only text[] := ARRAY[")));
    expect(block).toContain("'create_notification'");
    expect(sql).toContain("REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION %s TO service_role");
  });

  it("no migration gives clients an INSERT policy on notifications (negative control: an insert policy would make the direct write legal)", () => {
    const offenders: string[] = [];
    for (const f of readdirSync(MIG)) {
      if (!f.endsWith(".sql")) continue;
      const sql = readFileSync(join(MIG, f), "utf8");
      if (/create\s+policy[\s\S]*?\bon\s+(?:public\.)?notifications\s+for\s+(?:insert|all)\b/i.test(sql)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });
});

describe("R5 — every bell row for another user goes through the service-role helper", () => {
  it("the helper calls create_notification on the service-role client and never throws", () => {
    const src = read("src/lib/bell-notification.server.ts");
    expect(src).toContain('import { supabaseAdmin } from "@/integrations/supabase/client.server";');
    expect(src).toContain('supabaseAdmin.rpc("create_notification"');
    expect(src).toMatch(/catch \(e\)/);
    expect(src).not.toMatch(/from\("notifications"\)/);
  });

  for (const file of SITES) {
    it(`${file} has no direct notifications insert and no user-client create_notification`, () => {
      const src = read(file);
      expect(src).not.toMatch(/\.from\("notifications"\)\s*\.insert/);
      expect(src).not.toMatch(/\.from\("notifications"\)\s*\n\s*\.insert/);
      expect(src).not.toMatch(/supabase\.rpc\("create_notification"/);
      expect(src).not.toMatch(/notifyCustomerBestEffort\(supabase,/);
    });
  }

  it("the decision, message, waitlist, league, tournament, verification and attendance sites use the helper", () => {
    expect(read("src/lib/payments-flow.functions.ts")).toContain('logTag: "decidePayment.participant"');
    expect(read("src/lib/payments-flow.functions.ts")).toContain('logTag: "sendPaymentMessage.recipient"');
    expect(read("src/lib/host-ops.functions.ts")).toContain('logTag: "removeParticipant.waitlistPromoted"');
    expect(read("src/lib/leagues.functions.ts")).toContain('logTag: "approveRegistration.captain"');
    expect(read("src/lib/leagues.functions.ts")).toContain('logTag: "rejectRegistration.captain"');
    expect(read("src/lib/tournament-registrations.functions.ts")).toContain("createBellNotification({");
    expect(read("src/lib/tournaments.functions.ts")).toContain('logTag: "notifyClubCompetitionPublished"');
    expect(read("src/lib/verification.functions.ts")).toContain('logTag: "verification.earned"');
    expect(read("src/lib/attendance.functions.ts")).toContain('logTag: "attendance.hostVerified"');
    expect(read("src/lib/sessions.functions.ts")).toContain('logTag: "checkIn.verificationEarned"');
  });

  it("sessions.functions: the best-effort notifier is the allow-listed service-role adapter, not the caller's client", () => {
    // Re-anchored (planner review, 2026-10-20): the adapter moved to service-notifier.server.ts,
    // where the allow-list and the lazy client import are pinned. Its behaviour is in
    // service-notifier-allow-list.test.ts.
    const src = read("src/lib/sessions.functions.ts");
    expect(src).toContain('import { serviceNotifier } from "@/lib/service-notifier.server";');
    expect(src.match(/notifyCustomerBestEffort\(serviceNotifier,/g)?.length).toBe(3);
    const adapter = read("src/lib/service-notifier.server.ts");
    expect(adapter).toContain("if (fn !== SERVICE_NOTIFY_RPC) {");
    expect(adapter).toContain('import("@/integrations/supabase/client.server")');
  });

  it("the module keeps no static import of client.server where it was dynamic before", () => {
    for (const file of ["src/lib/sessions.functions.ts", "src/lib/host-ops.functions.ts", "src/lib/verification.functions.ts", "src/lib/tournaments.functions.ts", "src/lib/tournament-registrations.functions.ts", "src/lib/attendance.functions.ts"]) {
      expect(read(file), file).not.toMatch(/^import .*client\.server";$/m);
    }
  });
});

describe("R4 — host decisions and refunds write the status and the ledger row together", () => {
  // Re-anchored (2026-10-19 follow-up, 20261019170000). The old anchors pinned the
  // two-step order (ledger row, then status) that the atomic RPC removes. The atomic
  // call now comes first, and the two-step write sits behind `if (atomic === null)`,
  // which runs only before the migration is applied.
  it("decidePayment and processRefund call the atomic RPC first; the two-step write runs only when it is missing", () => {
    const src = read("src/lib/payments-flow.functions.ts");
    const decide = src.slice(src.indexOf("export const decidePayment"), src.indexOf("/** Host: list audit log entries"));
    const decideAtomic = decide.indexOf("decidePaymentAtomic(supabase, {");
    const decideFallback = decide.indexOf("if (atomic === null) {");
    expect(decideAtomic).toBeGreaterThan(-1);
    expect(decideFallback).toBeGreaterThan(decideAtomic);
    expect(decide.indexOf("recordLegacyLedgerRow(supabase, {")).toBeGreaterThan(decideFallback);
    expect(decide.indexOf("const patch: any")).toBeGreaterThan(decideFallback);
    const refund = src.slice(src.indexOf("export const processRefund"), src.indexOf("/** Host hides a payment-thread message"));
    const refundAtomic = refund.indexOf("refundPaymentAtomic(supabase, {");
    const refundFallback = refund.indexOf("if (atomic === null) {");
    expect(refundAtomic).toBeGreaterThan(-1);
    expect(refundFallback).toBeGreaterThan(refundAtomic);
    expect(refund.indexOf("recordLegacyLedgerRow(supabase, {")).toBeGreaterThan(refundFallback);
    expect(refund.indexOf('status: "refunded",')).toBeGreaterThan(refundFallback);
    // The host paths never insert into the ledger directly. requestRefund (payer)
    // keeps its direct insert as the fallback until 20261019130000 is applied, so
    // it is not checked here.
    expect(decide).not.toMatch(/from\("payment_refund_events"\)\.insert/);
    expect(refund).not.toMatch(/from\("payment_refund_events"\)\.insert/);
  });

  it("the payer-side legacy fallback in requestRefund is unchanged (payers cannot write the host vocabulary)", () => {
    const src = read("src/lib/payments-flow.functions.ts");
    expect(src).toContain('action: "refund_requested"');
  });
});

describe("the RPC-missing check (fallback) does not swallow real errors", () => {
  it("recognises a missing function by its name", () => {
    expect(isMissingRpc({ code: "PGRST202", message: "Could not find the function public.record_payment_refund_event(_action, _amount_cents, _note, _payment_id) in the schema cache" }, "record_payment_refund_event")).toBe(true);
    expect(isMissingRpc({ code: "42883", message: "function public.record_receipt_ocr_result(uuid, timestamp with time zone, text, jsonb, jsonb, text, boolean) does not exist" }, "record_receipt_ocr_result")).toBe(true);
  });

  it("negative control: the operator error 42883 is a real failure, not a missing RPC", () => {
    expect(isMissingRpc({ code: "42883", message: "operator does not exist: payment_review_status <> payment_status" }, "claim_my_receipt_ocr")).toBe(false);
  });

  it("negative control: a different function's missing error does not match this one", () => {
    expect(isMissingRpc({ code: "PGRST202", message: "Could not find the function public.claim_receipt_ocr(_payment_id) in the schema cache" }, "claim_my_receipt_ocr")).toBe(false);
  });

  it("negative control: a permission error on the right function is not treated as missing", () => {
    expect(isMissingRpc({ code: "42501", message: "permission denied for function record_payment_refund_event" }, "record_payment_refund_event")).toBe(false);
  });
});

describe("R7 — the payment message report upsert", () => {
  it("ignores a duplicate report instead of taking the UPDATE path reporters have no policy for", () => {
    const src = read("src/lib/payments-flow.functions.ts");
    const fn = src.slice(src.indexOf("export const reportPaymentMessage"), src.indexOf("/** Send a message in the host"));
    expect(fn).toContain('.from("payment_message_reports").upsert(');
    expect(fn).toContain('{ onConflict: "message_id,reporter_id", ignoreDuplicates: true }');
  });

  it("the shipped policies give reporters SELECT and INSERT only (negative control: no reporter UPDATE)", () => {
    const sql = readFileSync(join(MIG, "20260611093537_81d61e48-0d1d-4637-90bf-6a47cb52bdae.sql"), "utf8");
    expect(sql).toMatch(/reporter_select_own/);
    expect(sql).not.toMatch(/reporter_update/i);
  });
});
