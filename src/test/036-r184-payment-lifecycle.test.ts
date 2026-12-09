import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isActivePaymentParticipant, normalizeJoinedPaymentPlayers, partitionSessionPaymentRows, playersWithoutPayment } from "@/lib/session-payment-roster";

const server = readFileSync("src/lib/payments-flow.functions.ts", "utf8");
const view = readFileSync("src/routes/sessions_.$sessionId.payments.tsx", "utf8");

describe("Spec036 A196/A197 — payment queue follows actual joined roster", () => {
  const paidJoined={id:"pay-approved",user_id:"joined-1",status:"approved",participant_status:"joined",moderation_status:"active"};
  const oldVenue={id:"pay-pending",user_id:"left-2",status:"pending",participant_status:"left",moderation_status:"active"};
  const paidAttended={id:"pay-attended",user_id:"attended-3",status:"approved",participant_status:"attended",moderation_status:"active"};
  const kicked={id:"pay-kicked",user_id:"kicked-4",status:"pending",participant_status:"kicked",moderation_status:"removed"};

  it("moves departed/kicked payment attempts to read-only history, never active pending review",()=>{
    const {active,history}=partitionSessionPaymentRows([oldVenue,paidJoined,kicked,paidAttended]);
    expect(active.map(p=>p.id)).toEqual(["pay-approved","pay-attended"]);
    expect(history.map(p=>p.id)).toEqual(["pay-pending","pay-kicked"]);
    expect(isActivePaymentParticipant({participant_status:null})).toBe(false);
    expect(isActivePaymentParticipant({participant_status:"joined",moderation_status:"blocked"})).toBe(false);
    expect(isActivePaymentParticipant({participant_status:"waitlist"})).toBe(false);
  });

  it("lists actual joined players who submitted no payment, excluding the host and departed players",()=>{
    const joined=[
      {user_id:"host-0"},{user_id:"joined-1"},{user_id:"new-5"},{user_id:"attended-3"},
    ];
    const noPayment=playersWithoutPayment(joined,[paidJoined,oldVenue,paidAttended],"host-0");
    expect(noPayment.map(p=>p.user_id)).toEqual(["new-5"]);
    // No fake receipt id/status is created for the unsubmitted player.
    expect(noPayment[0]).toEqual({user_id:"new-5"});
  });

  it("normalizes untrusted joined roster rows without inventing IDs or names",()=>{
    const result=normalizeJoinedPaymentPlayers([
      {user_id:"good",profiles:{display_name:"Person",username:0}},
      {user_id:null,profiles:{display_name:"Bad"}},
      {no_id:true},
    ]);
    expect(result).toEqual([{user_id:"good",profiles:{display_name:"Person",username:null}}]);
  });

  it("fetches host-scoped lifecycle status and fails closed on roster lookup rejection",()=>{
    expect(server).toContain('.from("session_participants_host")');
    expect(server).toContain('.select("user_id, status, moderation_status, moderation_reason, moderated_at")');
    expect(server).toContain('if (partsError) throw new Error("Could not verify joined players for the payment console")');
    expect(server).toContain('participant_status: m?.status ?? null');
  });

  it("rejects host approval/venue confirmation for left, kicked, blocked and missing memberships",()=>{
    expect(server).toContain('The player is no longer an active participant. Their payment remains in history.');
    expect(server).toContain('Cannot confirm venue payment for someone who is not actively joined.');
    expect((server.match(/!\["joined", "attended"\]\.includes\(participant\.status\)/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(server).toContain('participant.moderation_status === "blocked"');
  });

  it("does not invent a payment record, hides departed from decisions and preserves read-only history",()=>{
    expect(view).toContain('partitionSessionPaymentRows(allPaymentRows)');
    expect(view).toContain('playersWithoutPayment(normalizeJoinedPaymentPlayers(participants ?? []), allPaymentRows, sessionMeta?.host_id ?? null)');
    // Copy lives in i18n now; the en string is "Joined players without payment submission".
    expect(view).toContain('aria-label={t("sd.pay.table.noSubmission")}');
    expect(view).toContain('Not submitted');
    expect(view).toContain('data-testid="departed-payment-history"');
    expect(view).toContain('Preserved for audit only.');
    expect(view).toContain('filtered.map((p) => (');
  });

  it("refreshes on joined/leaving roster events and published audit ledger, with focus/online backup",()=>{
    expect(view).toContain('table: "session_participants"');
    expect(view).toContain('table: "payment_audit_logs"');
    expect(view).not.toContain('table: "participant_payments"');
    expect(view).toContain('window.addEventListener("focus", reconcile)');
    expect(view).toContain('window.addEventListener("online", reconcile)');
    expect(view).toContain('refetchInterval: 15_000');
  });
});
