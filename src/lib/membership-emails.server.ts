/**
 * Membership lifecycle emails — receipt (activation + renewal) and reminders.
 *
 * All helpers are fail-silent: errors are caught and logged, never thrown,
 * so they cannot block activation / renewal / scheduled jobs.
 */
import { sendTemplatedEmailServer } from "@/lib/email-server";

const TIER_LABEL: Record<string, string> = {
  plus: "ILWIR+",
  pro: "ILWIR Pro",
  elite: "ILWIR Elite",
};

function money(cents: number | null | undefined, currency = "MYR"): string {
  const amount = ((cents ?? 0) as number) / 100;
  try {
    return new Intl.NumberFormat("en-MY", {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-MY", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(iso);
  }
}

/**
 * Send a transactional receipt for an activation or renewal event.
 * Idempotent — uses `membership_billing_events.receipt_sent_at` as the
 * dedupe latch. Safe to call multiple times for the same event.
 */
export async function sendMembershipReceipt(opts: {
  userId: string;
  tier: string;
  eventId: string; // membership_billing_events.event_id (HitPay or manual)
  isRenewal?: boolean;
}): Promise<{ ok: boolean; reason?: string }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Idempotency: only send if this billing event hasn't been receipted.
    const { data: ev } = await supabaseAdmin
      .from("membership_billing_events")
      .select("id, event_id, receipt_sent_at, payload, provider, provider_ref, user_id, tier")
      .eq("event_id", opts.eventId)
      .maybeSingle();
    if (!ev || ev.user_id!==opts.userId || ev.tier!==opts.tier) return { ok: false, reason: "event_missing" };
    if (ev.receipt_sent_at) return { ok: false, reason: "duplicate" };

    const snapshot=(ev.payload??{}) as Record<string,any>;
    const v2=snapshot.authority==="membership_charge_v2"||snapshot.authority==="membership_manual_receipt_v2";
    let ms:any,intent:any;
    if(v2){
      if(snapshot.authority==="membership_charge_v2"&&snapshot.payment_mode!=="live")return {ok:false,reason:"sandbox_no_delivery"};
      if(!Number.isSafeInteger(snapshot.amount_cents)||snapshot.amount_cents<=0||typeof snapshot.currency!=="string"||
         !["monthly","yearly"].includes(snapshot.cycle)||!Number.isFinite(Date.parse(snapshot.period_end))||
         !Number.isFinite(Date.parse(snapshot.period_start)))return {ok:false,reason:"receipt_snapshot_invalid"};
      intent=snapshot;ms=snapshot;
    }else{
      const membership=await supabaseAdmin.from("memberships").select("period_start,period_end").eq("user_id",opts.userId).eq("tier",opts.tier as any).maybeSingle();
      ms=membership.data;
      const old=await supabaseAdmin.from("membership_billing_intents").select("amount_cents,currency,cycle").eq("user_id",opts.userId).eq("tier",opts.tier as any).order("created_at",{ascending:false}).limit(1).maybeSingle();
      intent=old.data;
    }

    // User email
    const { data: userRow } = await supabaseAdmin.auth.admin.getUserById(opts.userId);
    const email = userRow?.user?.email;
    if (!email) {
      await supabaseAdmin
        .from("membership_billing_events")
        .update({ receipt_sent_at: new Date().toISOString() })
        .eq("id", ev.id);
      return { ok: false, reason: "no_email" };
    }

    const tierLabel = TIER_LABEL[opts.tier] ?? opts.tier.toUpperCase();
    const cycleLabel = intent?.cycle === "yearly" ? "Yearly" : "Monthly";
    const currency = intent?.currency ?? "MYR";
    const amountFormatted = money(intent?.amount_cents ?? null, currency);

    const res = await sendTemplatedEmailServer({
      templateName: "membership-receipt",
      recipientEmail: email,
      idempotencyKey: `mem-receipt:${ev.event_id}`,
      templateData: {
        mode: "receipt",
        tierLabel,
        amountFormatted,
        cycleLabel,
        periodStart: fmtDate(ms?.period_start ?? null),
        periodEnd: fmtDate(ms?.period_end ?? null),
        reference: ev.provider_ref ?? ev.event_id,
        isRenewal: !!opts.isRenewal,
      },
    });

    // Mark as sent regardless of provider success so we don't loop forever
    // on a poison address; failures are still recorded in `email_send_log`.
    await supabaseAdmin
      .from("membership_billing_events")
      .update({ receipt_sent_at: new Date().toISOString() })
      .eq("id", ev.id);

    return res;
  } catch (e) {
    console.warn("[mem-receipt] failed", (e as Error)?.message);
    return { ok: false, reason: "exception" };
  }
}

/**
 * T-3 renewal/end reminder for one membership row.
 * Uses `memberships.renewal_reminder_period_end` as the latch so each
 * cycle reminds at most once.
 */
export async function sendMembershipRenewalReminder(opts: {
  userId: string;
  tier: string;
  cancelAtPeriodEnd: boolean;
  periodEnd: string; // ISO
  /** R191: a gifted membership never renews, so it must never say it will. */
  provider?: string | null;
}): Promise<{ ok: boolean; reason?: string }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: ms } = await supabaseAdmin
      .from("memberships")
      .select("id, renewal_reminder_period_end")
      .eq("user_id", opts.userId)
      .eq("tier", opts.tier as any)
      .maybeSingle();
    if (!ms) return { ok: false, reason: "no_row" };
    if (
      ms.renewal_reminder_period_end &&
      new Date(ms.renewal_reminder_period_end).toISOString() ===
        new Date(opts.periodEnd).toISOString()
    ) {
      return { ok: false, reason: "already_sent" };
    }

    const {
      isRecipientInReminderQuietHours,
      membershipReminderIdempotencyKey,
    } = await import("@/lib/reminders.server");
    if (await isRecipientInReminderQuietHours(opts.userId)) {
      return { ok: false, reason: "quiet_hours_deferred" };
    }
    const idempotencyKey = membershipReminderIdempotencyKey(
      opts.userId,
      opts.tier,
      opts.periodEnd,
    );

    // In-app notification (always)
    const tierLabel = TIER_LABEL[opts.tier] ?? opts.tier.toUpperCase();
    const dateStr = (() => {
      try {
        return new Date(opts.periodEnd).toLocaleDateString("en-MY", {
          day: "numeric",
          month: "short",
        });
      } catch {
        return opts.periodEnd;
      }
    })();

    const isGift = opts.provider === "gift";

    const { data: intent } = await supabaseAdmin
      .from("membership_billing_intents")
      .select("amount_cents, currency")
      .eq("user_id", opts.userId)
      .eq("tier", opts.tier as any)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const amountFormatted = money(intent?.amount_cents ?? null, intent?.currency ?? "MYR");

    // tierLabel already includes the "ILWIR" prefix (e.g. "ILWIR Pro") —
    // do NOT prepend it again or the title reads "ILWIR ILWIR Pro …".
    const title = isGift
      ? `Your ${tierLabel} membership ends in 3 days`
      : opts.cancelAtPeriodEnd
        ? `Your ${tierLabel} ends in 3 days`
        : `Your ${tierLabel} renews in 3 days`;
    const body = isGift
      ? `Ends ${dateStr}. Nothing is charged when it ends.`
      : opts.cancelAtPeriodEnd
        ? `Ends ${dateStr} — resubscribe anytime to keep your features.`
        : `Renews ${dateStr} — ${amountFormatted}.`;

    try {
      const { enqueueNotification } = await import("@/lib/notify.server");
      const enq = await enqueueNotification({
        userId: opts.userId,
        category: "system",
        type: "membership_reminder",
        title,
        body,
        link: "/membership/billing",
        dedupKey: idempotencyKey,
        priority: 6,
      });
      if (!enq.sent && enq.reason.startsWith("rpc_")) {
        await supabaseAdmin.rpc("create_notification", {
          _user_id: opts.userId,
          _type: "membership_reminder",
          _title: title,
          _body: body,
          _link: "/membership/billing",
        } as any);
      }
    } catch (e) {
      console.warn("[mem-reminder] notification failed", (e as Error)?.message);
    }

    // Optional email — best-effort.
    try {
      const { data: userRow } = await supabaseAdmin.auth.admin.getUserById(opts.userId);
      const email = userRow?.user?.email;
      if (email) {
        await sendTemplatedEmailServer({
          templateName: "membership-receipt",
          recipientEmail: email,
          idempotencyKey,
          templateData: {
            mode: isGift
              ? "reminder-gift"
              : opts.cancelAtPeriodEnd
                ? "reminder-end"
                : "reminder-renew",
            tierLabel,
            amountFormatted: isGift ? "No charge" : amountFormatted,
            cycleLabel: "—",
            periodStart: "—",
            periodEnd: fmtDate(opts.periodEnd),
            reference: "—",
          },
        });
      }
    } catch (e) {
      console.warn("[mem-reminder] email failed", (e as Error)?.message);
    }

    // Latch
    await supabaseAdmin
      .from("memberships")
      .update({ renewal_reminder_period_end: opts.periodEnd })
      .eq("id", ms.id);

    return { ok: true };
  } catch (e) {
    console.warn("[mem-reminder] failed", (e as Error)?.message);
    return { ok: false, reason: "exception" };
  }
}

/**
 * R191 — tell the member they were given a membership.
 * In-app bell first (the same proven path as the renewal reminder), email second.
 * Never includes the staff note. Fail-silent.
 */
export async function sendMembershipGiftNotice(opts: {
  userId: string;
  tier: string;
  kind: "gift" | "trial";
  expiresAt: string;
  grantedBy: string | null;
}): Promise<{ ok: boolean; reason?: string }> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const tierLabel = TIER_LABEL[opts.tier] ?? opts.tier.toUpperCase();
    const dateStr = fmtDate(opts.expiresAt);
    const isTrial = opts.kind === "trial";

    let gifter = "the ILWIR team";
    if (opts.grantedBy) {
      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("username,display_name")
        .eq("id", opts.grantedBy)
        .maybeSingle();
      const name =
        (prof?.display_name ?? "").trim() || (prof?.username ? `@${prof.username}` : "");
      if (name) gifter = name;
    }

    const title = isTrial
      ? `Your ${tierLabel} free trial has started`
      : `${tierLabel} was gifted to you`;
    const body = isTrial
      ? `Runs until ${dateStr}. No charge and no auto-renew.`
      : `From ${gifter}. Runs until ${dateStr}. No charge and no auto-renew.`;
    const dedupeKey = `membership_gift:${opts.userId}:${new Date(opts.expiresAt).toISOString()}`;

    try {
      const { enqueueNotification } = await import("@/lib/notify.server");
      const enq = await enqueueNotification({
        userId: opts.userId,
        category: "system",
        type: "membership_gift",
        title,
        body,
        link: "/membership/billing",
        dedupKey: dedupeKey,
        priority: 8,
      });
      if (!enq.sent && enq.reason.startsWith("rpc_")) {
        await supabaseAdmin.rpc("create_notification", {
          _user_id: opts.userId,
          _type: "membership_gift",
          _title: title,
          _body: body,
          _link: "/membership/billing",
        } as any);
      }
    } catch (e) {
      console.warn("[mem-gift] notification failed", (e as Error)?.message);
    }

    try {
      const { data: userRow } = await supabaseAdmin.auth.admin.getUserById(opts.userId);
      const email = userRow?.user?.email;
      if (email) {
        await sendTemplatedEmailServer({
          templateName: "membership-receipt",
          recipientEmail: email,
          idempotencyKey: dedupeKey,
          templateData: {
            mode: isTrial ? "trial" : "gift",
            tierLabel,
            gifterName: gifter,
            amountFormatted: "No charge",
            cycleLabel: isTrial ? "Free trial" : "Gift",
            periodStart: fmtDate(new Date().toISOString()),
            periodEnd: dateStr,
            reference: "—",
          },
        });
      }
    } catch (e) {
      console.warn("[mem-gift] email failed", (e as Error)?.message);
    }

    return { ok: true };
  } catch (e) {
    console.warn("[mem-gift] failed", (e as Error)?.message);
    return { ok: false, reason: "exception" };
  }
}
