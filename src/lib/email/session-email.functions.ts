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

function isInQuietHours(start?: string | null, end?: string | null, now = new Date()): boolean {
  if (!start || !end) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const parse = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const a = parse(start);
  const b = parse(end);
  if (a === b) return false;
  if (a < b) return cur >= a && cur < b;
  return cur >= a || cur < b;
}

export const sendSessionEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (d: {
      session_id: string;
      template_name: string;
      template_data?: Record<string, any>;
    }) =>
      z
        .object({
          session_id: z.string().uuid(),
          template_name: z.string().min(2).max(80),
          template_data: z.record(z.string(), z.any()).optional(),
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
      return { ok: false, reason: "no_recipients", message: "No active participants to email yet." } as const;
    }

    const ids = Array.from(recipientIds);
    const { data: profs } = await supabaseAdmin
      .from("profiles_private")
      .select("id, notif_minimal_mode, notif_quiet_start, notif_quiet_end, notif_sessions, notif_session_emails")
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
        is_test: false,
      };
      if (!email) {
        skipped += 1;
        dispatchRows.push({ ...base, status: "skipped", reason: "no_email" });
        continue;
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
          sessionTitle: session.title,
          sessionUrl: `https://ilwirsports.app/sessions/${session.id}`,
          ...(data.template_data ?? {}),
        },
        idempotencyKey,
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
