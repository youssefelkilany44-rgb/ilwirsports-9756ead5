import {
  sendMembershipReceipt,
  sendMembershipRenewalReminder,
} from "@/lib/membership-emails.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const USER_ID = "c4e67932-ac7a-4510-a21e-050992e5aaa7";
const TIER = "pro";
const EVENT_ID = `proof-activation-${Date.now()}`;

async function main() {
  console.log("\n=== 1. RECEIPT EMAIL ===");

  // Insert billing event
  const { data: ev, error: insErr } = await supabaseAdmin
    .from("membership_billing_events")
    .insert({
      provider: "hitpay",
      event_id: EVENT_ID,
      event_type: "activation",
      provider_ref: `hp_${EVENT_ID}`,
      user_id: USER_ID,
      payload: { simulated: true, tier: TIER },
    })
    .select()
    .single();
  if (insErr) throw insErr;
  console.log("inserted billing event:", ev.id, ev.event_id);

  // Send 1
  const r1 = await sendMembershipReceipt({ userId: USER_ID, tier: TIER, eventId: EVENT_ID });
  console.log("send #1 →", r1);

  // Send 2 (should dedupe)
  const r2 = await sendMembershipReceipt({ userId: USER_ID, tier: TIER, eventId: EVENT_ID });
  console.log("send #2 →", r2, "(expect duplicate)");

  // Verify email_send_log
  const { data: logs } = await supabaseAdmin
    .from("email_send_log")
    .select("id, template_name, recipient_email, status, message_id, created_at")
    .eq("template_name", "membership-receipt")
    .order("created_at", { ascending: false })
    .limit(5);
  // Recipient addresses are masked: this output is pasted into reports and logs.
  const maskEmail = (e: unknown) =>
    typeof e === "string" ? e.replace(/^(.).*(@.*)$/, "$1***$2") : e;
  console.log(
    "recent membership-receipt rows:",
    (logs ?? []).map((l: any) => ({ ...l, recipient_email: maskEmail(l.recipient_email) })),
  );

  // Verify receipt_sent_at
  const { data: ev2 } = await supabaseAdmin
    .from("membership_billing_events")
    .select("event_id, receipt_sent_at")
    .eq("event_id", EVENT_ID)
    .single();
  console.log("billing event after send:", ev2);

  console.log("\n=== 3. T-3 REMINDER ===");
  // Set period_end to ~3 days from now and clear reminder latch
  const period_end = new Date(Date.now() + 3 * 24 * 3600_000).toISOString();
  const { data: msUpd } = await supabaseAdmin
    .from("memberships")
    .update({ period_end, renewal_reminder_period_end: null, cancel_at_period_end: false })
    .eq("user_id", USER_ID)
    .eq("tier", TIER)
    .select()
    .single();
  console.log(
    "nudged membership period_end →",
    msUpd?.period_end,
    "cancel_at_period_end=",
    msUpd?.cancel_at_period_end,
  );

  const r3 = await sendMembershipRenewalReminder({
    userId: USER_ID,
    tier: TIER,
    cancelAtPeriodEnd: false,
    periodEnd: period_end,
  });
  console.log("reminder #1 →", r3, "(expect ok:true)");

  const r4 = await sendMembershipRenewalReminder({
    userId: USER_ID,
    tier: TIER,
    cancelAtPeriodEnd: false,
    periodEnd: period_end,
  });
  console.log("reminder #2 →", r4, "(expect already_sent)");

  const { data: reminderLogs } = await supabaseAdmin
    .from("email_send_log")
    .select("template_name, recipient_email, status, created_at")
    .eq("template_name", "membership-receipt")
    .order("created_at", { ascending: false })
    .limit(5);
  console.log("recent rows after reminder:", reminderLogs);

  const { data: msAfter } = await supabaseAdmin
    .from("memberships")
    .select("renewal_reminder_period_end, period_end")
    .eq("user_id", USER_ID)
    .eq("tier", TIER)
    .single();
  console.log("membership reminder latch:", msAfter);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("FATAL", e);
    process.exit(1);
  });
