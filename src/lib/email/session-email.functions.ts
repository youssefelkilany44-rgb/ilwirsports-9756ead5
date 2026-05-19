/**
 * Host-only session email dispatcher.
 *
 * Caps & safeguards (all server-side, can't be bypassed by the client):
 *   - Caller must be the session host.
 *   - Per-session cap: 2 dispatches per 24h (the elite emails are not a
 *     marketing megaphone — they're a disciplined operational tool).
 *   - Templates restricted to the operational ILWIR transactional registry.
 *   - Each recipient: suppression + minimal_mode + quiet_hours respected
 *     (suppression at the email layer, prefs at the profile layer).
 *   - Quiet hours / minimal mode honored unless the host chose a critical
 *     template (cancellation, weather alert, venue change).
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
  return cur >= a || cur < b; // wraps midnight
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

    // 1. Validate template
    if (!ALLOWED_TEMPLATES.has(data.template_name) || !TEMPLATES[data.template_name]) {
      throw new Error("Template not allowed");
    }
    const isCritical = CRITICAL_TEMPLATES.has(data.template_name);

    // 2. Host check
    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, title, start_at")
      .eq("id", data.session_id)
      .single();
    if (sErr || !session) throw new Error("Session not found");
    if (session.host_id !== userId) throw new Error("Only the host can send session emails");

    // 3. Per-session cap (skipped for critical templates)
    if (!isCritical) {
      const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
      const { count } = await supabaseAdmin
        .from("session_email_dispatches")
        .select("id", { count: "exact", head: true })
        .eq("session_id", data.session_id)
        .gte("created_at", since);
      if ((count ?? 0) >= DAILY_CAP) {
        return {
          ok: false,
          reason: "daily_cap_reached",
          message: `This session already used its ${DAILY_CAP} emails for today. Critical alerts (cancellation, weather, venue) can still be sent.`,
        } as const;
      }
    }

    // 4. Recipients — joined / attended participants + host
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

    // 5. Resolve emails (from auth.users via admin) + per-user prefs
    const ids = Array.from(recipientIds);
    const { data: profs } = await supabaseAdmin
      .from("profiles_private")
      .select("user_id, notif_minimal_mode, notif_quiet_start, notif_quiet_end, notif_sessions")
      .in("user_id", ids);
    const prefByUser = new Map<string, any>(
      (profs ?? []).map((p: any) => [p.user_id, p]),
    );
    // Fetch emails one-by-one via admin API (small recipient sets).
    const emailByUser = new Map<string, string>();
    for (const uid of ids) {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
      const e = u?.user?.email;
      if (e) emailByUser.set(uid, e);
    }

    let sent = 0;
    let skipped = 0;
    const idempotencyBase = `session:${data.session_id}:${data.template_name}:${Math.floor(
      Date.now() / 60_000,
    )}`;

    for (const profile of profs ?? []) {
      const email = (profile as any).email as string | undefined;
      if (!email) {
        skipped += 1;
        continue;
      }
      // Skip non-critical sends for users in minimal mode, quiet hours, or
      // who muted the sessions category.
      if (!isCritical) {
        if ((profile as any).notif_minimal_mode) {
          skipped += 1;
          continue;
        }
        if ((profile as any).notif_sessions === false) {
          skipped += 1;
          continue;
        }
        if (
          isInQuietHours(
            (profile as any).notif_quiet_start,
            (profile as any).notif_quiet_end,
          )
        ) {
          skipped += 1;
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
        idempotencyKey: `${idempotencyBase}:${(profile as any).user_id}`,
      });
      if (res.sent) sent += 1;
      else skipped += 1;
    }

    // 6. Record dispatch
    await supabaseAdmin.from("session_email_dispatches").insert({
      session_id: data.session_id,
      host_id: userId,
      template_name: data.template_name,
      recipient_count: sent,
      skipped_count: skipped,
    });

    return { ok: true, sent, skipped } as const;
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
    const { count } = await supabaseAdmin
      .from("session_email_dispatches")
      .select("id", { count: "exact", head: true })
      .eq("session_id", data.session_id)
      .gte("created_at", since);
    const used = count ?? 0;
    return { used, cap: DAILY_CAP, remaining: Math.max(0, DAILY_CAP - used) };
  });
