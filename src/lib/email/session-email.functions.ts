/**
 * Host-only session email dispatcher.
 *
 * Caps & safeguards (all server-side, can't be bypassed by the client):
 *   - Caller must be the session host.
 *   - Per-session cap: 2 MANUALLY COMPOSED batches per 24h.
 *   - Event-critical templates are restricted to real server-owned state changes;
 *     a host cannot invent an "emergency" to bypass the cap or user opt-out.
 *   - Each recipient: suppression + minimal_mode + quiet_hours +
 *     notif_session_emails respected (unless template is critical).
 *   - Every recipient produces ONE session_email_dispatches row with full
 *     status / reason / message_id / idempotency_key so we can audit later.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { isInQuietHours } from "@/lib/quiet-hours";
import { hostComposerMaySend, hostRetryMaySend, sameCanonicalRecipient } from "@/lib/email/session-host-email-policy";

const DAILY_CAP = 2;
// Emergency/safety notices are sent by validated server-side session events.
// The host composer does not get to mark a message critical by changing a
// template name: that would bypass quotas, quiet hours and opt-outs.

/**
 * Host-supplied template fields are plain message text only: links, markup,
 * link/URL/subject/sender keys and control characters are removed so a host
 * cannot phish participants or impersonate ILWIR. Server-owned fields
 * (session title, link) are applied after this and always win.
 */
const BLOCKED_HOST_KEY = /(url|link|href|src|subject|from|reply|email|html)/i;
export function sanitizeHostTemplateData(
  input: Record<string, unknown> | undefined,
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(input ?? {})) {
    if (BLOCKED_HOST_KEY.test(k)) continue;
    if (typeof v !== "string") {
      out[k] = v as number | boolean | null;
      continue;
    }
    out[k] = v
      .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "")
      .replace(/<[^>]*>/g, "")
      .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link removed]")
      .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|my|co|xyz|link|ly|me|info|biz)\b\S*/gi, "[link removed]")
      .slice(0, 500);
  }
  return out;
}

/**
 * T034 retry key policy (pure, unit-tested).
 * Retry reuses the original dispatch's idempotency key so a provider-timeout
 * that actually delivered cannot produce a second email. A rotated
 * `retry:<stamp>` key is only the fallback when the original row predates
 * keyed dispatches. Negative control: given an original key, the function
 * MUST return it unchanged.
 */
export function retryIdempotencyKey(
  originalKey: string | null | undefined,
  batchKey: string,
  recipientRef: string | null | undefined,
): string {
  if (originalKey) return originalKey;
  return `${batchKey}:retry:${Date.now()}:${recipientRef ?? "unknown"}`;
}

export const sendSessionEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      template_name: string;
      template_data?: Record<string, any>;
      qa_mode?: boolean;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          template_name: z.string().min(2).max(80),
          template_data: z
            .record(
              z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/),
              z.union([z.string().max(1000), z.number(), z.boolean(), z.null()]),
            )
            .refine((o) => Object.keys(o).length <= 20, "Too many template fields")
            .optional(),
          qa_mode: z.boolean().optional(),
        })
        .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;

    if (!hostComposerMaySend(data.template_name) || !TEMPLATES[data.template_name]) {
      throw new Error("Template not allowed");
    }
    // Every host-initiated message respects the normal quotas/preferences.
    const isCritical = false;

    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, title, start_at")
      .eq("id", data.session_id)
      .single();
    if (sErr || !session) throw new Error("Session not found");
    if (session.host_id !== userId) throw new Error("Only the host can send session emails");

    // R199: reserve quota atomically after finding recipients, before external
    // provider side effects. A preflight read races against concurrent Workers.

    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", data.session_id);
    const recipientIds = new Set<string>();
    for (const p of parts ?? []) {
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "attended") continue;
      if (p.user_id) recipientIds.add(p.user_id);
    }
    if (recipientIds.size === 0) {
      return {
        ok: false,
        reason: "no_recipients",
        message: "No active participants to email yet.",
      } as const;
    }

    const ids = Array.from(recipientIds);
    const { data: profs, error: prefReadError } = await supabaseAdmin
      .from("profiles_private")
      .select(
        "id, notif_minimal_mode, notif_quiet_start, notif_quiet_end, notif_sessions, notif_session_emails",
      )
      .in("id", ids);
    // R200: a provider query error or unreadable response is NOT consent.
    // Fail before reserving a batch slot or contacting the email provider.
    if (prefReadError || !Array.isArray(profs)) {
      return { ok: false, reason: "recipient_preferences_unavailable",
        message: "Player email preferences could not be verified. No emails were sent." } as const;
    }
    const prefByUser = new Map<string, any>(profs.map((p: any) => [p.id, p]));
    if (prefByUser.size === 0) {
      return { ok: false, reason: "no_eligible_recipients",
        message: "No participants have verified email preferences yet." } as const;
    }
    const emailByUser = new Map<string, string>();
    for (const uid of ids) {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
      const e = u?.user?.email;
      if (e) emailByUser.set(uid, e);
    }

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    // Random, server-owned batch key prevents minute-bucket collisions.
    // Recipient suffixes keep provider idempotency per message.
    const idempotencyBase =
      "session:" + data.session_id + ":" + data.template_name + ":" + crypto.randomUUID();
    const { data: quotaClaim, error: quotaError } = await supabaseAdmin.rpc(
      "reserve_session_host_email_slot" as any,
      { p_session_id: data.session_id, p_host_id: userId, p_batch_key: idempotencyBase },
    );
    const claim = quotaClaim as
      | { allowed?: boolean; reason?: string; remaining?: number }
      | null;
    if (quotaError || claim?.allowed !== true) {
      const exhausted = !quotaError && claim?.reason === "daily_cap_reached";
      return {
        ok: false,
        reason: exhausted ? "daily_cap_reached" : "quota_unavailable",
        message: exhausted
          ? "This session already used its " + DAILY_CAP + " manual email batches in the rolling 24-hour window."
          : "The secure host email quota could not be reserved; no emails were sent.",
      } as const;
    }
    const dispatchRows: any[] = [];

    for (const uid of ids) {
      const email = emailByUser.get(uid);
      const idempotencyKey = `${idempotencyBase}:${uid}`;
      const base = {
        session_id: data.session_id,
        host_id: userId,
        template_name: data.template_name,
        window_key: "host",
        source: "host",
        recipient_user_id: uid,
        recipient_email: email?.toLowerCase() ?? null,
        idempotency_key: idempotencyKey,
        is_test: data.qa_mode === true,
      };
      if (!email) {
        skipped += 1;
        dispatchRows.push({ ...base, status: "skipped", reason: "no_email" });
        continue;
      }
      // T034 QA guard (first line of defence; the shared funnel re-checks).
      if (data.qa_mode === true) {
        const { qaRecipientAllowed } = await import("@/lib/email/send.server");
        if (!qaRecipientAllowed(email).allowed) {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason: "qa_inbox_guard" });
          continue;
        }
      }
      const profile: any = prefByUser.get(uid);
      // Missing/corrupt private profile: skip THIS recipient with an auditable
      // reason, never interpret absent preference flags as permission.
      if (!profile || typeof profile.notif_minimal_mode !== "boolean" ||
          typeof profile.notif_sessions !== "boolean" ||
          typeof profile.notif_session_emails !== "boolean") {
        skipped += 1;
        dispatchRows.push({ ...base, status: "skipped", reason: "preferences_unavailable" });
        continue;
      }
      if (!isCritical) {
        if (profile.notif_minimal_mode) {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason: "minimal_mode" });
          continue;
        }
        if (profile.notif_session_emails === false) {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason: "user_opt_out" });
          continue;
        }
        if (profile.notif_sessions === false) {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason: "sessions_disabled" });
          continue;
        }
        if (isInQuietHours(profile.notif_quiet_start, profile.notif_quiet_end)) {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason: "quiet_hours" });
          continue;
        }
      }
      const res = await sendTransactionalEmailServer({
        templateName: data.template_name,
        recipientEmail: email,
        templateData: {
          ...sanitizeHostTemplateData(data.template_data),
          // Server-owned fields last so host input can never override the link.
          sessionTitle: session.title,
          sessionUrl: `https://ilwirsports.app/sessions/${session.id}`,
        },
        idempotencyKey,
        qaOnly: data.qa_mode === true,
      });
      if (res.sent) {
        sent += 1;
        dispatchRows.push({ ...base, status: "sent", message_id: res.messageId });
      } else {
        const reason = (res as any).reason ?? "unknown";
        if (reason === "suppressed" || reason === "token_used_no_suppression") {
          skipped += 1;
          dispatchRows.push({ ...base, status: "skipped", reason });
        } else {
          failed += 1;
          dispatchRows.push({ ...base, status: "failed", reason });
        }
      }
    }

    if (dispatchRows.length > 0) {
      await supabaseAdmin.from("session_email_dispatches").insert(dispatchRows as any);
    }

    return { ok: true, sent, skipped, failed, batchKey: idempotencyBase } as const;
  });

/** Remaining host-manual email batches in the rolling 24h window (R199). */
export const getSessionEmailQuota = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!session || session.host_id !== userId) {
      throw new Error("Host only");
    }
    // The authoritative read deduplicates legacy dispatches and new slots.
    // Never silently fall back to the old non-atomic cap on RPC failure.
    const { data: quota, error } = await supabaseAdmin.rpc(
      "read_session_host_email_quota" as any,
      { p_session_id: data.session_id, p_host_id: userId },
    );
    const result = quota as
      | { allowed?: boolean; used?: number; cap?: number; remaining?: number }
      | null;
    if (error || result?.allowed !== true) {
      return { used: null, cap: DAILY_CAP, remaining: 0, unavailable: true };
    }
    return {
      used: result.used ?? null,
      cap: DAILY_CAP,
      remaining: Math.max(0, Math.min(DAILY_CAP, result.remaining ?? 0)),
      unavailable: false,
    };
  });

/**
 * Live delivery status for a host email batch.
 *
 * Reads session_email_dispatches rows whose idempotency_key starts with
 * `${batchKey}:` (one row per recipient) and, for rows that were queued
 * successfully (status='sent', i.e. enqueued), upgrades the status using
 * the latest email_send_log entry for that message_id — pending → sent
 * → failed/dlq/bounced/complained/suppressed.
 *
 * Returns aggregate counts plus a per-recipient breakdown the host can
 * expand to inspect skip / failure reasons.
 */
export const getSessionEmailDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; batch_key: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        batch_key: z.string().min(8).max(200),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!session || session.host_id !== userId) {
      throw new Error("Host only");
    }

    const { data: rows } = await supabaseAdmin
      .from("session_email_dispatches")
      .select(
        "recipient_email, recipient_user_id, status, reason, message_id, idempotency_key, created_at",
      )
      .eq("session_id", data.session_id)
      .like("idempotency_key", `${data.batch_key}:%`);

    const dispatches = (rows ?? []) as any[];
    const messageIds = dispatches.map((r) => r.message_id).filter((m): m is string => !!m);

    // Latest email_send_log row per message_id (dedupe by message_id).
    const logByMsgId = new Map<string, { status: string; error_message: string | null }>();
    if (messageIds.length > 0) {
      const { data: logs } = await supabaseAdmin
        .from("email_send_log")
        .select("message_id, status, error_message, created_at")
        .in("message_id", messageIds)
        .order("created_at", { ascending: false });
      for (const l of (logs ?? []) as any[]) {
        if (l.message_id && !logByMsgId.has(l.message_id)) {
          logByMsgId.set(l.message_id, {
            status: l.status,
            error_message: l.error_message,
          });
        }
      }
    }

    type Item = {
      recipient: string;
      status: "delivered" | "queued" | "failed" | "skipped" | "bounced" | "suppressed";
      reason: string | null;
    };
    const items: Item[] = [];
    let delivered = 0;
    let queued = 0;
    let failed = 0;
    let skipped = 0;

    for (const r of dispatches) {
      const recipient = (r.recipient_email as string | null) ?? "unknown";
      // Skipped / failed at enqueue time are terminal.
      if (r.status === "skipped") {
        skipped += 1;
        items.push({ recipient, status: "skipped", reason: r.reason ?? null });
        continue;
      }
      if (r.status === "failed") {
        failed += 1;
        items.push({ recipient, status: "failed", reason: r.reason ?? null });
        continue;
      }
      // status === 'sent' (enqueued). Upgrade with provider status.
      const log = r.message_id ? logByMsgId.get(r.message_id) : null;
      const provider = log?.status ?? "pending";
      if (provider === "sent") {
        delivered += 1;
        items.push({ recipient, status: "delivered", reason: null });
      } else if (provider === "bounced") {
        failed += 1;
        items.push({ recipient, status: "bounced", reason: log?.error_message ?? "bounced" });
      } else if (provider === "complained") {
        failed += 1;
        items.push({ recipient, status: "failed", reason: log?.error_message ?? "complained" });
      } else if (provider === "suppressed") {
        skipped += 1;
        items.push({ recipient, status: "suppressed", reason: log?.error_message ?? "suppressed" });
      } else if (provider === "dlq" || provider === "failed") {
        failed += 1;
        items.push({ recipient, status: "failed", reason: log?.error_message ?? provider });
      } else {
        queued += 1;
        items.push({ recipient, status: "queued", reason: null });
      }
    }

    return {
      total: dispatches.length,
      delivered,
      queued,
      failed,
      skipped,
      items,
      settled: queued === 0,
    };
  });

/**
 * Recent host email batches for this session (latest 10), grouped by
 * idempotency prefix. Powers the in-sheet history table and CSV export.
 */
export const getSessionEmailHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string }) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .single();
    if (!session || session.host_id !== userId) throw new Error("Host only");

    const { data: rows } = await supabaseAdmin
      .from("session_email_dispatches")
      .select(
        "template_name, status, reason, message_id, idempotency_key, recipient_email, created_at",
      )
      .eq("session_id", data.session_id)
      .eq("source", "host")
      .order("created_at", { ascending: false })
      .limit(500);

    type Batch = {
      batch_key: string;
      template_name: string;
      created_at: string;
      total: number;
      sent: number;
      skipped: number;
      failed: number;
    };
    const map = new Map<string, Batch>();
    for (const r of (rows ?? []) as any[]) {
      const key = (r.idempotency_key as string | null)?.split(":").slice(0, 4).join(":");
      if (!key) continue;
      const b =
        map.get(key) ??
        ({
          batch_key: key,
          template_name: r.template_name,
          created_at: r.created_at,
          total: 0,
          sent: 0,
          skipped: 0,
          failed: 0,
        } as Batch);
      b.total += 1;
      if (r.status === "sent") b.sent += 1;
      else if (r.status === "skipped") b.skipped += 1;
      else b.failed += 1;
      if (r.created_at < b.created_at) b.created_at = r.created_at;
      map.set(key, b);
    }
    const batches = Array.from(map.values())
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .slice(0, 10);
    return { batches };
  });

/**
 * Re-send a single actually failed delivery from a previous host batch.
 * The original provider key is reused, and the recipient's CURRENT membership,
 * email identity, notification preferences and QA-only restriction are checked.
 * Never retry event-critical notices or a delivered/opted-out recipient.
 */
export const resendSessionEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { session_id: string; batch_key: string; recipient_email: string }) =>
    z
      .object({
        session_id: z.string().uuid(),
        batch_key: z.string().min(8).max(200),
        recipient_email: z.string().email().max(254),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: session } = await supabase
      .from("sessions")
      .select("id, host_id, title")
      .eq("id", data.session_id)
      .single();
    if (!session || session.host_id !== userId) throw new Error("Host only");

    const canonicalRecipient = data.recipient_email.trim().toLowerCase();
    // Strict session/batch identity: no caller-supplied SQL LIKE wildcards.
    // R199: accept old minute-bucket OR new server UUID batch keys, never
    // caller wildcards, cross-session prefixes or arbitrary suffixes.
    const batchPattern = /^session:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[a-z-]+:(?:[0-9]{7,15}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
    if (!batchPattern.test(data.batch_key) ||
        !data.batch_key.startsWith("session:" + data.session_id + ":")) {
      return { ok: false, reason: "batch_not_authorized" } as const;
    }
    const { data: orig } = await supabaseAdmin
      .from("session_email_dispatches")
      .select("template_name, recipient_user_id, recipient_email, status, idempotency_key, message_id, is_test")
      .eq("session_id", data.session_id)
      .eq("source", "host")
      .like("idempotency_key", data.batch_key + ":%")
      // Exact equality, not a wildcard matching user-controlled email.
      .eq("recipient_email", canonicalRecipient)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!orig) throw new Error("Original dispatch not found");
    // Host-initiated retries cannot replay event-critical messages.
    if (!hostComposerMaySend(orig.template_name as string)) {
      return { ok: false, reason: "system_event_only" } as const;
    }
    let providerStatus: string | null = null;
    if (orig.status === "sent" && orig.message_id) {
      const { data: lastLog, error: logError } = await supabaseAdmin
        .from("email_send_log")
        .select("status")
        .eq("message_id", orig.message_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (logError) return { ok: false, reason: "delivery_status_unavailable" } as const;
      providerStatus = lastLog?.status ?? null;
    }
    if (!hostRetryMaySend(orig.template_name, orig.status, providerStatus)) {
      return { ok: false, reason: "retry_not_permitted" } as const;
    }

    // A historical failed delivery does not license contact with former
    // players or override their changed email address or notification opt-out.
    const recipientId = orig.recipient_user_id;
    if (!recipientId || !sameCanonicalRecipient(canonicalRecipient, orig.recipient_email)) {
      return { ok: false, reason: "recipient_not_authorized" } as const;
    }
    const { data: member, error: memberError } = await supabaseAdmin
      .from("session_participants")
      .select("user_id,status,moderation_status")
      .eq("session_id", data.session_id)
      .eq("user_id", recipientId)
      .maybeSingle();
    if (memberError || !member ||
        (member.status !== "joined" && member.status !== "attended") ||
        (member.moderation_status && member.moderation_status !== "active")) {
      return { ok: false, reason: "recipient_no_longer_active" } as const;
    }
    const { data: account, error: identityError } =
      await supabaseAdmin.auth.admin.getUserById(recipientId);
    if (identityError || !sameCanonicalRecipient(canonicalRecipient, account?.user?.email)) {
      return { ok: false, reason: "recipient_email_changed" } as const;
    }
    const { data: pref, error: prefError } = await supabaseAdmin
      .from("profiles_private")
      .select("notif_minimal_mode,notif_session_emails,notif_sessions,notif_quiet_start,notif_quiet_end")
      .eq("id", recipientId)
      .maybeSingle();
    if (prefError || !pref || pref.notif_minimal_mode ||
        pref.notif_session_emails === false || pref.notif_sessions === false ||
        isInQuietHours(pref.notif_quiet_start, pref.notif_quiet_end)) {
      return { ok: false, reason: "recipient_notification_preferences" } as const;
    }

    // T034 — reuse the ORIGINAL idempotency key, never rotate it on retry.
    // If the first attempt timed out after the provider stored the send, the
    // provider dedupes on this key and no second email goes out. A fresh
    // `retry:<stamp>` key would defeat that dedupe and double-deliver.
    const idempotencyKey = retryIdempotencyKey(
      (orig as any).idempotency_key as string | null,
      data.batch_key,
      orig.recipient_user_id ?? data.recipient_email,
    );
    const res = await sendTransactionalEmailServer({
      templateName: orig.template_name as string,
      recipientEmail: canonicalRecipient,
      qaOnly: orig.is_test === true,
      templateData: {
        sessionTitle: (session as any).title,
        sessionUrl: `https://ilwirsports.app/sessions/${session.id}`,
      },
      idempotencyKey,
    });

    const base: any = {
      session_id: data.session_id,
      host_id: userId,
      template_name: orig.template_name,
      window_key: "host",
      source: "host",
      recipient_user_id: orig.recipient_user_id,
      recipient_email: canonicalRecipient,
      idempotency_key: idempotencyKey,
      is_test: orig.is_test === true,
    };
    if (res.sent) {
      base.status = "sent";
      base.message_id = res.messageId;
    } else {
      const reason = (res as any).reason ?? "unknown";
      base.status = reason === "suppressed" ? "skipped" : "failed";
      base.reason = reason;
    }
    await supabaseAdmin.from("session_email_dispatches").insert(base as any);
    return {
      ok: res.sent === true,
      reason: res.sent ? null : ((res as any).reason ?? null),
    } as const;
  });
