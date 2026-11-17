/**
 * Host-only session email dispatcher.
 *
 * Caps & safeguards (all server-side, can't be bypassed by the client):
 *   - Caller must be the session host.
 *   - Per-session cap: 2 host-sourced dispatches per 24h.
 *   - Templates restricted to the operational ILWIR transactional registry.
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

const DAILY_CAP = 2;
const CRITICAL_TEMPLATES = new Set([
  "session-cancelled",
  "session-rescheduled",
  "venue-update",
  "weather-alert",
]);

const ALLOWED_TEMPLATES = new Set([
  "session-prep",
  "session-arrival",
  "check-in-open",
  "session-thank-you",
  "session-cancelled",
  "session-rescheduled",
  "venue-update",
  "weather-alert",
  "host-announcement",
  "ramadan-adjustment",
]);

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

    if (!ALLOWED_TEMPLATES.has(data.template_name) || !TEMPLATES[data.template_name]) {
      throw new Error("Template not allowed");
    }
    const isCritical = CRITICAL_TEMPLATES.has(data.template_name);

    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, title, start_at")
      .eq("id", data.session_id)
      .single();
    if (sErr || !session) throw new Error("Session not found");
    if (session.host_id !== userId) throw new Error("Only the host can send session emails");

    // Per-session cap (skipped for critical templates). We count distinct
    // host-sourced dispatch *batches* by their minute-bucket idempotency
    // prefix, so a multi-recipient send counts as 1.
    if (!isCritical) {
      const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
      const { data: recent } = await supabaseAdmin
        .from("session_email_dispatches")
        .select("idempotency_key")
        .eq("session_id", data.session_id)
        .eq("source", "host")
        .gte("created_at", since);
      const batches = new Set<string>();
      for (const r of recent ?? []) {
        const k = (r as any).idempotency_key as string | null;
        if (k) batches.add(k.split(":").slice(0, 4).join(":"));
      }
      if (batches.size >= DAILY_CAP) {
        return {
          ok: false,
          reason: "daily_cap_reached",
          message: `This session already used its ${DAILY_CAP} emails for today. Critical alerts (cancellation, weather, venue) can still be sent.`,
        } as const;
      }
    }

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
    const { data: profs } = await supabaseAdmin
      .from("profiles_private")
      .select(
        "id, notif_minimal_mode, notif_quiet_start, notif_quiet_end, notif_sessions, notif_session_emails",
      )
      .in("id", ids);
    const prefByUser = new Map<string, any>((profs ?? []).map((p: any) => [p.id, p]));
    const emailByUser = new Map<string, string>();
    for (const uid of ids) {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
      const e = u?.user?.email;
      if (e) emailByUser.set(uid, e);
    }

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const minuteBucket = Math.floor(Date.now() / 60_000);
    const idempotencyBase = `session:${data.session_id}:${data.template_name}:${minuteBucket}`;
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
      const profile: any = prefByUser.get(uid) ?? {};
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

/** How many host emails remain today on this session. */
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
    const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
    const { data: recent } = await supabaseAdmin
      .from("session_email_dispatches")
      .select("idempotency_key")
      .eq("session_id", data.session_id)
      .eq("source", "host")
      .gte("created_at", since);
    const batches = new Set<string>();
    for (const r of recent ?? []) {
      const k = (r as any).idempotency_key as string | null;
      if (k) batches.add(k.split(":").slice(0, 4).join(":"));
    }
    const used = batches.size;
    return { used, cap: DAILY_CAP, remaining: Math.max(0, DAILY_CAP - used) };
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
 * Re-send a single failed/suppressed recipient from a previous batch. Bypasses
 * the daily cap (it's a retry of an already-counted send) but still respects
 * suppression unless the template is critical. Writes a fresh dispatch row.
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

    const { data: orig } = await supabaseAdmin
      .from("session_email_dispatches")
      .select("template_name, recipient_user_id, recipient_email, status, idempotency_key")
      .eq("session_id", data.session_id)
      .like("idempotency_key", `${data.batch_key}:%`)
      .ilike("recipient_email", data.recipient_email)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!orig) throw new Error("Original dispatch not found");
    if (!ALLOWED_TEMPLATES.has(orig.template_name as string)) {
      throw new Error("Template not allowed");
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
      recipientEmail: data.recipient_email,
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
      recipient_email: data.recipient_email.toLowerCase(),
      idempotency_key: idempotencyKey,
      is_test: false,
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
