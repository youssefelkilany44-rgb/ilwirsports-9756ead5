/**
 * Server-only auto-email dispatcher for MATERIAL host session edits.
 *
 * Reuses the existing ILWIR transactional email engine
 * (sendTransactionalEmailServer → transactional_emails pgmq queue) that
 * powers session reminders and host-sent session emails. Writes one
 * `session_email_dispatches` row per recipient with source='host' so the
 * host's existing "Delivered / Failed / Skipped" delivery view reflects
 * edit-emails alongside manual sends.
 *
 * NEVER throws — a failed email must NOT break the underlying edit save.
 * Enqueue failures are still recorded (status='failed' with reason) so the
 * delivery view surfaces them; only unexpected exceptions are swallowed and
 * logged to the server console.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

type AutoEmailArgs = {
  sessionId: string;
  hostId: string;
  templateName: "session-rescheduled" | "venue-update" | "session-cancelled";
  title: string;
  body: string;
  /** Path (or absolute URL) opened by the email CTA. */
  url?: string;
  /** Stable batch key for idempotency + delivery lookup. */
  batchKey: string;
  /** Critical templates bypass minimal_mode / opt-out / quiet hours. */
  critical: boolean;
};

function isInQuietHours(
  start?: string | null,
  end?: string | null,
  now = new Date(),
): boolean {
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

export async function autoEmailSessionParticipants(
  args: AutoEmailArgs,
): Promise<{ sent: number; skipped: number; failed: number } | null> {
  try {
    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", args.sessionId);

    const recipientIds = new Set<string>();
    for (const p of (parts ?? []) as any[]) {
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "attended") continue;
      if (p.user_id && p.user_id !== args.hostId) recipientIds.add(p.user_id);
    }
    if (recipientIds.size === 0) return { sent: 0, skipped: 0, failed: 0 };

    const ids = Array.from(recipientIds);
    const { data: profs } = await supabaseAdmin
      .from("profiles_private")
      .select(
        "id, notif_minimal_mode, notif_quiet_start, notif_quiet_end, notif_sessions, notif_session_emails",
      )
      .in("id", ids);
    const prefByUser = new Map<string, any>(
      (profs ?? []).map((p: any) => [p.id, p]),
    );

    const emailByUser = new Map<string, string>();
    for (const uid of ids) {
      try {
        const { data: u } = await supabaseAdmin.auth.admin.getUserById(uid);
        const e = u?.user?.email;
        if (e) emailByUser.set(uid, e);
      } catch {
        // ignore — user will be marked skipped:no_email
      }
    }

    // Idempotency preflight — if this exact batch already produced dispatch
    // rows (repeat edit inside the same minute bucket), skip re-enqueue and
    // still record one skipped:duplicate row per recipient so the delivery
    // view surfaces the suppressed retry.
    const { data: existingRows } = await supabaseAdmin
      .from("session_email_dispatches")
      .select("idempotency_key")
      .like("idempotency_key", `${args.batchKey}:%`);
    const alreadyDispatched = new Set(
      (existingRows ?? []).map((r: any) => r.idempotency_key as string),
    );

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    const dispatchRows: any[] = [];



    for (const uid of ids) {
      const email = emailByUser.get(uid);
      const idempotencyKey = `${args.batchKey}:${uid}`;
      const base = {
        session_id: args.sessionId,
        host_id: args.hostId,
        template_name: args.templateName,
        window_key: "auto-edit",
        source: "host" as const,
        recipient_user_id: uid,
        recipient_email: email?.toLowerCase() ?? null,
        idempotency_key: idempotencyKey,
        is_test: false,
      };
      if (alreadyDispatched.has(idempotencyKey)) {
        skipped += 1;
        dispatchRows.push({ ...base, status: "skipped", reason: "duplicate" });
        continue;
      }
      if (!email) {
        skipped += 1;
        dispatchRows.push({ ...base, status: "skipped", reason: "no_email" });
        continue;
      }
      const profile: any = prefByUser.get(uid) ?? {};
      if (!args.critical) {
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
        templateName: args.templateName,
        recipientEmail: email,
        templateData: {
          title: args.title,
          body: args.body,
          url: args.url ?? `/sessions/${args.sessionId}`,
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
      // Record every attempt — including enqueue failures — so the host's
      // delivery view surfaces them (CHANGE 4).
      const { error: insErr } = await supabaseAdmin
        .from("session_email_dispatches")
        .insert(dispatchRows as any);
      if (insErr) {
        console.error("[auto-email] dispatch insert failed", insErr.message);
      }
    }
    return { sent, skipped, failed };
  } catch (e: any) {
    console.error("[auto-email] unexpected failure", e?.message ?? e);
    return null;
  }
}
