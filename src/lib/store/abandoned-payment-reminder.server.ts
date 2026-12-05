/**
 * Abandoned HitPay payment reminder (owner request 2026-12-05).
 * One transactional email per order, ~25 min into the 30-min reservation.
 * ADDITIVE: reads via store_payment_reminder_due_v1, never writes to orders,
 * payments or store_payment_attempts. The claim row is written BEFORE the send,
 * so a retry, overlapping cron runs or a provider failure can never mail twice.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

export type DueReminder = {
  order_id: string;
  user_id: string | null;
  guest_email: string | null;
  shipping_name: string | null;
  pay_url: string;
  total_cents: number;
  currency: string;
  reservation_expires_at: string;
};

export function formatReminderTotal(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-MY", { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export async function runAbandonedPaymentReminders(limit = 50, nowMs = Date.now()) {
  const out = { due: 0, sent: 0, already_claimed: 0, no_recipient: 0, failed: 0 };
  const { data, error } = await supabaseAdmin.rpc("store_payment_reminder_due_v1" as never, { p_limit: limit } as never);
  if (error) throw new Error(`due_unavailable:${error.code ?? "unknown"}`);
  const due = (data ?? []) as DueReminder[];
  out.due = due.length;
  for (const o of due) {
    try {
      let email = (o.guest_email ?? "").trim();
      if (!email && o.user_id) {
        const u = await supabaseAdmin.auth.admin.getUserById(o.user_id);
        email = u.data.user?.email ?? "";
      }
      if (!email) {
        out.no_recipient += 1;
        continue;
      }
      const { data: claimed } = await supabaseAdmin.rpc("store_payment_reminder_claim_v1" as never, { p_order: o.order_id } as never);
      if (claimed !== true) {
        out.already_claimed += 1;
        continue;
      }
      const minutesLeft = Math.max(1, Math.floor((Date.parse(o.reservation_expires_at) - nowMs) / 60_000));
      const r = await sendTransactionalEmailServer({
        templateName: "payment-reminder",
        recipientEmail: email,
        idempotencyKey: `payment-reminder:${o.order_id}`,
        templateData: {
          orderNumber: o.order_id.slice(0, 8).toUpperCase(),
          payUrl: o.pay_url,
          totalFormatted: formatReminderTotal(o.total_cents, o.currency),
          minutesLeft,
          customerName: (o.shipping_name ?? "").split(" ")[0] || undefined,
        },
      });
      await supabaseAdmin.rpc("store_payment_reminder_settle_v1" as never, { p_order: o.order_id, p_status: r.sent ? "sent" : "failed" } as never);
      if (r.sent) out.sent += 1;
      else out.failed += 1;
    } catch {
      out.failed += 1;
    }
  }
  return out;
}
