import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PAID_SESSION_EXPOSURE_STATES,
  countDistinctPaidSessionUsers,
} from "@/lib/admin-session-paid-exposure";

const engagement = readFileSync("src/lib/admin-user-engagement.functions.ts", "utf8");
const roster = readFileSync("src/lib/admin-sessions-list.functions.ts", "utf8");

describe("Spec036 N04: actual PostgreSQL primary keys in engagement pages", () => {
  it("does not order id-less prefs and presence tables by nonexistent id", () => {
    expect(engagement).toContain('.from("user_sport_prefs").select("user_id").order("user_id"');
    expect(engagement).toContain('.from("user_presence").select("user_id, last_seen_at").order("user_id"');
    expect(engagement).not.toContain('.from("user_sport_prefs").select("user_id").order("id"');
    expect(engagement).not.toContain('.from("user_presence").select("user_id, last_seen_at").order("id"');
    expect(engagement).toContain('await assertAdmin(supabase, userId)');
    expect(engagement).toContain("if (raw.some((r) => !r.complete))");
  });
});

describe("Spec036 staff roster: payments belong to participant_payments", () => {
  it("requires staff auth, reads the correct table, and fails closed", () => {
    expect(roster).toContain("await requireStaff(supabase, userId)");
    expect(roster).toContain('.from("session_participants")');
    expect(roster).toContain('.select("user_id, status, joined_at, attended_at")');
    expect(roster).not.toContain("attended_at, payment_status");
    expect(roster).toContain('.from("participant_payments")');
    expect(roster).toContain('.eq("session_id", data.sessionId)');
    expect(roster).toContain('.in("status", [...PAID_SESSION_EXPOSURE_STATES])');
    expect(roster).toContain(".order(\"id\", { ascending: true })");
    expect(roster).toContain("if (!paidRows.complete)");
    expect(roster).toContain("countDistinctPaidSessionUsers(paidRows.rows)");
    expect(roster).not.toContain('p.payment_status === "paid"');
  });
  it("counts captured and refund-requested customers exactly once", () => {
    expect(PAID_SESSION_EXPOSURE_STATES).toEqual(["approved","refund_requested"]);
    expect(countDistinctPaidSessionUsers([
      {user_id:"a",status:"approved"},
      {user_id:"a",status:"refund_requested"},
      {user_id:"b",status:"pending"},
      {user_id:"c",status:"rejected"},
      {user_id:"d",status:"refund_requested"},
      {user_id:"e",status:"approved"},
      {user_id:null,status:"approved"},
    ])).toBe(3);
  });
  it("does not warn of already captured money for pending, rejected or empty rows", () => {
    expect(countDistinctPaidSessionUsers([])).toBe(0);
    expect(countDistinctPaidSessionUsers([{user_id:"a",status:"pending"},{user_id:"b",status:"reupload_requested"},{user_id:"c",status:"rejected"}])).toBe(0);
  });
});
