/**
 * Spec 028 T090 + T091 — Transactional WhatsApp dispatcher & session-end auto review links.
 *
 * Rules enforced:
 * 1. Flag `whatsapp_transactional_enabled` (default OFF).
 * 2. Approved Meta template allow-list + WhatsApp Business Cloud API connector.
 * 3. Consent record in `whatsapp_preferences` (`opted_in = true`); if migration
 *    `20261028100000` is unapplied (`42P01` / `PGRST205` / `42703`), returns
 *    `[feature_pending_migration]` cleanly without throwing.
 * 4. Market quiet hours (`22:00–08:00 Asia/Kuala_Lumpur`) + recipient quiet hours defer.
 * 5. Daily cap (`WHATSAPP_DAILY_CAP`, default 100/day MYT) + monthly cap (`950/month`).
 * 6. Session-end auto review link uses idempotent key `review:<session>:<user>` and
 *    targets `attended` + opted-in participants with verified phone numbers only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { isInQuietHours, QUIET_HOURS_TZ } from "@/lib/quiet-hours";
import { APP_ORIGIN } from "@/lib/routes";
import { isQaSessionRow } from "@/lib/session-qa";
import type { WhatsAppTemplate } from "@/lib/whatsapp/adapter.server";
import {
  deliverWhatsAppTemplate,
  whatsappConnectorConfigured,
  type WhatsAppGatewayResult,
} from "@/lib/whatsapp/gateway.server";
import {
  evaluateWhatsAppPolicy,
  isApprovedWhatsAppTemplate,
  whatsappDailyCap,
  whatsappDayStart,
  whatsappFlagEnabled,
  whatsappMonthStart,
  whatsappMonthlyCap,
} from "@/lib/whatsapp/policy.server";
import {
  REVIEW_WHATSAPP_KIND,
  REVIEW_WHATSAPP_TEMPLATE,
  whatsappNameParam,
  whatsappSessionParam,
} from "@/lib/whatsapp/review-dispatch.server";

export const MARKET_QUIET_START = "22:00:00";
export const MARKET_QUIET_END = "08:00:00";

export type TransactionalWhatsAppResult =
  | { ok: true; status: "sent"; providerMessageId: string | null }
  | { ok: true; status: "already_sent" }
  | {
      ok: false;
      code:
        | "flag_off"
        | "not_configured"
        | "unapproved_template"
        | "feature_pending_migration"
        | "not_opted_in"
        | "no_verified_phone"
        | "quiet_hours"
        | "daily_cap_reached"
        | "cap_reached"
        | "send_failed";
      message: string;
    };

function isMissingMigrationError(error: { code?: string | null; message?: string | null } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "42703") return true;
  return /relation .*whatsapp_(preferences|message_log).* does not exist/i.test(
    String(error.message ?? ""),
  );
}

function isUniqueViolation(error: { code?: string | null } | null): boolean {
  return error?.code === "23505";
}

export function reviewWhatsAppIdempotencyKey(sessionId: string, userId: string): string {
  return `review:${sessionId}:${userId}`;
}

export function isMarketQuietHours(now: Date = new Date()): boolean {
  return isInQuietHours(MARKET_QUIET_START, MARKET_QUIET_END, now, QUIET_HOURS_TZ);
}

/**
 * Send a single transactional WhatsApp template message to a user who has opted in.
 */
export async function dispatchTransactionalWhatsApp(
  input: {
    userId: string;
    sessionId?: string | null;
    kind: string;
    template: WhatsAppTemplate;
    now?: Date;
  },
  options: {
    deliver?: (to: string, template: WhatsAppTemplate) => Promise<WhatsAppGatewayResult>;
  } = {},
): Promise<TransactionalWhatsAppResult> {
  const now = input.now ?? new Date();

  if (!whatsappFlagEnabled()) {
    return {
      ok: false,
      code: "flag_off",
      message: "[flag_off] WhatsApp transactional messaging is disabled — enable whatsapp_transactional_enabled first.",
    };
  }
  if (!isApprovedWhatsAppTemplate(input.template.name)) {
    return {
      ok: false,
      code: "unapproved_template",
      message: `[unapproved_template] Template "${input.template.name}" is not in the approved Meta template list — register and approve it before sending.`,
    };
  }
  if (!whatsappConnectorConfigured()) {
    return {
      ok: false,
      code: "not_configured",
      message: "[not_configured] WhatsApp Business Cloud API credentials are not configured — set WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN.",
    };
  }
  if (isMarketQuietHours(now)) {
    return {
      ok: false,
      code: "quiet_hours",
      message: "[quiet_hours] Message deferred during 22:00–08:00 MYT quiet hours — retry after 08:00 MYT.",
    };
  }

  const [prefRes, profileRes, privRes, dayCountRes, monthCountRes] = await Promise.all([
    supabaseAdmin
      .from("whatsapp_preferences")
      .select("user_id, opted_in")
      .eq("user_id", input.userId)
      .maybeSingle(),
    supabaseAdmin
      .from("profiles")
      .select("id, phone, phone_verified_at")
      .eq("id", input.userId)
      .maybeSingle(),
    supabaseAdmin
      .from("profiles_private")
      .select("notif_quiet_start, notif_quiet_end, reminder_timezone")
      .eq("id", input.userId)
      .maybeSingle(),
    supabaseAdmin
      .from("whatsapp_message_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", whatsappDayStart(now)),
    supabaseAdmin
      .from("whatsapp_message_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", whatsappMonthStart(now)),
  ]);

  if (
    isMissingMigrationError(prefRes.error) ||
    isMissingMigrationError(dayCountRes.error) ||
    isMissingMigrationError(monthCountRes.error)
  ) {
    return {
      ok: false,
      code: "feature_pending_migration",
      message:
        "[feature_pending_migration] WhatsApp consent and outbound log tables require migration 20261028100000 — apply migration in Phase C.",
    };
  }

  const userTz = privRes.data?.reminder_timezone || QUIET_HOURS_TZ;
  let userInQuiet = false;
  if (privRes.data?.notif_quiet_start && privRes.data?.notif_quiet_end) {
    try {
      userInQuiet = isInQuietHours(
        privRes.data.notif_quiet_start,
        privRes.data.notif_quiet_end,
        now,
        userTz,
      );
    } catch {
      userInQuiet = isInQuietHours(
        privRes.data.notif_quiet_start,
        privRes.data.notif_quiet_end,
        now,
        QUIET_HOURS_TZ,
      );
    }
  }

  const policy = evaluateWhatsAppPolicy({
    flagEnabled: true,
    connectorConfigured: true,
    templateName: input.template.name,
    optedIn: prefRes.data?.opted_in === true,
    inQuietHours: userInQuiet,
    sentToday: dayCountRes.count ?? 0,
    dailyCap: whatsappDailyCap(),
    sentThisMonth: monthCountRes.count ?? 0,
    monthlyCap: whatsappMonthlyCap(),
  });
  if (!policy.allowed) {
    return {
      ok: false,
      code: policy.reason,
      message: `[${policy.reason}] WhatsApp policy blocked transactional delivery — check consent and cap settings.`,
    };
  }

  const verifiedPhone =
    profileRes.data?.phone_verified_at && profileRes.data?.phone
      ? profileRes.data.phone.trim()
      : null;
  if (!verifiedPhone) {
    return {
      ok: false,
      code: "no_verified_phone",
      message: "[no_verified_phone] Recipient has no verified phone number — skip WhatsApp send.",
    };
  }

  const claim = await supabaseAdmin.from("whatsapp_message_log").insert({
    kind: input.kind,
    session_id: input.sessionId ?? null,
    user_id: input.userId,
    template: input.template.name,
    status: "queued",
  });
  if (claim.error) {
    if (isUniqueViolation(claim.error)) return { ok: true, status: "already_sent" };
    if (isMissingMigrationError(claim.error)) {
      return {
        ok: false,
        code: "feature_pending_migration",
        message:
          "[feature_pending_migration] WhatsApp outbound log requires migration 20261028100000 — apply migration in Phase C.",
      };
    }
    return {
      ok: false,
      code: "send_failed",
      message: "[send_failed] Could not claim WhatsApp outbound log slot — retry later.",
    };
  }

  const deliver = options.deliver ?? ((to, tpl) => deliverWhatsAppTemplate(to, tpl));
  const sent = await deliver(verifiedPhone, input.template);
  const finalStatus = sent.status === "sent" ? "sent" : sent.status === "not_configured" ? "skipped" : "failed";

  let settleQuery = supabaseAdmin
    .from("whatsapp_message_log")
    .update({
      status: finalStatus,
      provider_message_id: sent.status === "sent" ? sent.providerMessageId : null,
    })
    .eq("user_id", input.userId)
    .eq("template", input.template.name);
  settleQuery = input.sessionId
    ? settleQuery.eq("session_id", input.sessionId)
    : settleQuery.is("session_id", null);
  await settleQuery;

  if (sent.status === "sent") {
    return { ok: true, status: "sent", providerMessageId: sent.providerMessageId };
  }
  return {
    ok: false,
    code: sent.status === "not_configured" ? "not_configured" : "send_failed",
    message: `[${sent.status === "not_configured" ? "not_configured" : "send_failed"}] WhatsApp template delivery did not succeed.`,
  };
}

/**
 * T091: After a session ends, enqueue one review-link WhatsApp message per
 * attended + opted-in participant with idempotent key `review:<session>:<user>`,
 * respecting market and per-user quiet hours.
 */
export async function enqueueSessionEndReviewWhatsApp(
  sessionId: string,
  options: {
    now?: Date;
    deliver?: (to: string, template: WhatsAppTemplate) => Promise<WhatsAppGatewayResult>;
  } = {},
): Promise<{
  ok: boolean;
  code?: string;
  enqueued: number;
  skipped: number;
  deferred: number;
}> {
  if (!whatsappFlagEnabled() || !whatsappConnectorConfigured()) {
    return { ok: true, code: "flag_off", enqueued: 0, skipped: 0, deferred: 0 };
  }

  const now = options.now ?? new Date();
  if (isMarketQuietHours(now)) {
    return { ok: true, code: "quiet_hours_deferred", enqueued: 0, skipped: 0, deferred: 1 };
  }

  const { data: session, error: sessionErr } = await supabaseAdmin
    .from("sessions")
    .select("id, title, slug, host_id, status, end_at, visibility")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionErr || !session || session.status === "cancelled" || isQaSessionRow(session)) {
    return { ok: true, enqueued: 0, skipped: 0, deferred: 0 };
  }

  const ended =
    session.status === "completed" ||
    Boolean(session.end_at && Date.parse(session.end_at) <= now.getTime());
  if (!ended) {
    return { ok: true, code: "session_not_ended", enqueued: 0, skipped: 0, deferred: 0 };
  }

  const [rosterRes, reviewsRes] = await Promise.all([
    supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", sessionId)
      .eq("status", "attended"),
    supabaseAdmin
      .from("session_reviews")
      .select("reviewer_id")
      .eq("session_id", sessionId),
  ]);
  if (rosterRes.error) return { ok: false, code: "roster_read_failed", enqueued: 0, skipped: 0, deferred: 0 };

  const reviewedIds = new Set(
    (reviewsRes.data ?? [])
      .map((r) => r.reviewer_id)
      .filter((id): id is string => Boolean(id)),
  );
  const attendedIds = Array.from(
    new Set(
      (rosterRes.data ?? [])
        .filter(
          (p) =>
            p.user_id &&
            p.user_id !== session.host_id &&
            (p.moderation_status ?? "active") === "active" &&
            !reviewedIds.has(p.user_id),
        )
        .map((p) => p.user_id),
    ),
  );
  if (attendedIds.length === 0) return { ok: true, enqueued: 0, skipped: 0, deferred: 0 };

  const dedupeKeys = attendedIds.map((uid) => reviewWhatsAppIdempotencyKey(sessionId, uid));
  const [prefsRes, profilesRes, privsRes, historyRes, dayCountRes, monthCountRes] = await Promise.all([
    supabaseAdmin
      .from("whatsapp_preferences")
      .select("user_id, opted_in")
      .in("user_id", attendedIds),
    supabaseAdmin
      .from("profiles")
      .select("id, display_name, phone, phone_verified_at")
      .in("id", attendedIds),
    supabaseAdmin
      .from("profiles_private")
      .select("id, notif_quiet_start, notif_quiet_end, reminder_timezone")
      .in("id", attendedIds),
    supabaseAdmin
      .from("notification_history")
      .select("user_id, dedupe_key")
      .in("user_id", attendedIds)
      .in("dedupe_key", dedupeKeys),
    supabaseAdmin
      .from("whatsapp_message_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", whatsappDayStart(now)),
    supabaseAdmin
      .from("whatsapp_message_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", whatsappMonthStart(now)),
  ]);

  if (
    isMissingMigrationError(prefsRes.error) ||
    isMissingMigrationError(dayCountRes.error) ||
    isMissingMigrationError(monthCountRes.error)
  ) {
    return {
      ok: false,
      code: "feature_pending_migration",
      enqueued: 0,
      skipped: attendedIds.length,
      deferred: 0,
    };
  }

  const optedIn = new Set(
    (prefsRes.data ?? []).filter((r) => r.opted_in).map((r) => r.user_id),
  );
  const profilesById = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
  const privById = new Map((privsRes.data ?? []).map((p) => [p.id, p]));
  const alreadyKeys = new Set(
    (historyRes.data ?? [])
      .map((h) => h.dedupe_key)
      .filter((k): k is string => Boolean(k)),
  );

  let sentToday = dayCountRes.count ?? 0;
  let sentThisMonth = monthCountRes.count ?? 0;
  const dailyCap = whatsappDailyCap();
  const monthlyCap = whatsappMonthlyCap();
  const reviewUrl = `${APP_ORIGIN}/session/${encodeURIComponent(session.slug || session.id)}/review`;

  let enqueued = 0;
  let skipped = 0;
  let deferred = 0;

  for (const userId of attendedIds) {
    const idempotencyKey = reviewWhatsAppIdempotencyKey(sessionId, userId);
    if (alreadyKeys.has(idempotencyKey)) {
      skipped += 1;
      continue;
    }

    const priv = privById.get(userId);
    if (priv?.notif_quiet_start && priv?.notif_quiet_end) {
      const tz = priv.reminder_timezone || QUIET_HOURS_TZ;
      let quiet = false;
      try {
        quiet = isInQuietHours(priv.notif_quiet_start, priv.notif_quiet_end, now, tz);
      } catch {
        quiet = isInQuietHours(priv.notif_quiet_start, priv.notif_quiet_end, now, QUIET_HOURS_TZ);
      }
      if (quiet) {
        deferred += 1;
        continue;
      }
    }

    const decision = evaluateWhatsAppPolicy({
      flagEnabled: true,
      connectorConfigured: true,
      templateName: REVIEW_WHATSAPP_TEMPLATE,
      optedIn: optedIn.has(userId),
      sentToday,
      dailyCap,
      sentThisMonth,
      monthlyCap,
    });
    if (!decision.allowed) {
      skipped += 1;
      continue;
    }

    const profile = profilesById.get(userId);
    const phone = profile?.phone_verified_at && profile?.phone ? profile.phone.trim() : null;
    if (!phone) {
      skipped += 1;
      continue;
    }

    const claim = await supabaseAdmin.from("whatsapp_message_log").insert({
      kind: REVIEW_WHATSAPP_KIND,
      session_id: sessionId,
      user_id: userId,
      template: REVIEW_WHATSAPP_TEMPLATE,
      status: "queued",
    });
    if (claim.error) {
      if (isUniqueViolation(claim.error)) {
        skipped += 1;
        continue;
      }
      if (isMissingMigrationError(claim.error)) {
        return {
          ok: false,
          code: "feature_pending_migration",
          enqueued,
          skipped: skipped + 1,
          deferred,
        };
      }
      skipped += 1;
      continue;
    }

    const deliver = options.deliver ?? ((to, tpl) => deliverWhatsAppTemplate(to, tpl));
    const res = await deliver(phone, {
      name: REVIEW_WHATSAPP_TEMPLATE,
      languageCode: "en",
      parameters: [
        whatsappNameParam(profile?.display_name ?? null),
        whatsappSessionParam(session.title ?? null),
        reviewUrl,
      ],
    });

    if (res.status === "sent") {
      await Promise.all([
        supabaseAdmin
          .from("whatsapp_message_log")
          .update({ status: "sent", provider_message_id: res.providerMessageId })
          .eq("user_id", userId)
          .eq("session_id", sessionId)
          .eq("template", REVIEW_WHATSAPP_TEMPLATE),
        supabaseAdmin.from("notification_history").insert({
          user_id: userId,
          category: "sessions",
          title: `Review ${session.title ?? "your session"}`,
          body: "Share your post-session rating.",
          url: `/session/${encodeURIComponent(session.slug || session.id)}/review`,
          dedupe_key: idempotencyKey,
          status: "delivered",
        }),
      ]);
      sentToday += 1;
      sentThisMonth += 1;
      enqueued += 1;
    } else {
      await supabaseAdmin
        .from("whatsapp_message_log")
        .update({ status: res.status === "not_configured" ? "skipped" : "failed" })
        .eq("user_id", userId)
        .eq("session_id", sessionId)
        .eq("template", REVIEW_WHATSAPP_TEMPLATE);
      skipped += 1;
    }
  }

  return { ok: true, enqueued, skipped, deferred };
}
