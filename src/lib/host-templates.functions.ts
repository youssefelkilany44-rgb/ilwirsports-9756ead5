/**
 * Host operation push — sends one of the 16 ILWIR `HOST_TEMPLATES` to the
 * host + every active joined participant of a session.
 *
 * Rate caps (per session):
 *   - max 4 host_op pushes per session, lifetime
 *   - 10-minute cooldown between host_op pushes on the same session
 *
 * Caps are enforced server-side by counting rows in
 * `notification_deliveries` whose metadata.session_id matches and
 * category = 'host_op'. The central `enqueueNotification` still applies
 * per-user prefs, quiet hours, and dedupe on top of this.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

import {
  HOST_TEMPLATES,
  TEMPLATES_BY_KEY,
  interpolateTemplate,
  type HostTemplateKey,
} from "@/lib/host-templates";

const MAX_PER_SESSION = 4;
const COOLDOWN_MIN = 10;

const TEMPLATE_KEYS = HOST_TEMPLATES.map((t) => t.key) as [HostTemplateKey, ...HostTemplateKey[]];

export const sendHostTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        sessionId: z.string().uuid(),
        templateKey: z.enum(TEMPLATE_KEYS),
        vars: z.record(z.string().min(1).max(80), z.string().min(1).max(200)).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };

    // Verify caller is the host (RLS-scoped read).
    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, title")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (sErr) throw new Error(sErr.message);
    if (!session) throw new Error("Session not found");
    if (session.host_id !== userId) {
      throw new Error("Only the session host can send these pushes");
    }

    const template = TEMPLATES_BY_KEY[data.templateKey];
    if (!template) throw new Error("Unknown template");

    // Per-session cap + cooldown. Look at sent (sent_at not null) rows in
    // notification_deliveries matching this session + host_op. A single
    // host_op fan-out writes one row per recipient — to count it as ONE
    // send we group by sent_at minute.
    const { data: sent } = await supabaseAdmin
      .from("notification_deliveries")
      .select("sent_at, metadata")
      .eq("category", "host_op")
      .like("metadata->>session_id", data.sessionId)
      .not("sent_at", "is", null)
      .order("sent_at", { ascending: false })
      .limit(500);

    const sendBuckets = new Set<string>();
    let lastSentMs = 0;
    for (const r of sent ?? []) {
      if (!r.sent_at) continue;
      const minute = new Date(r.sent_at).toISOString().slice(0, 16);
      sendBuckets.add(minute);
      const ms = new Date(r.sent_at).getTime();
      if (ms > lastSentMs) lastSentMs = ms;
    }
    if (sendBuckets.size >= MAX_PER_SESSION) {
      throw new Error(`Cap reached: max ${MAX_PER_SESSION} host pushes per session.`);
    }
    if (lastSentMs > 0 && Date.now() - lastSentMs < COOLDOWN_MIN * 60_000) {
      const waitMin = Math.ceil((COOLDOWN_MIN * 60_000 - (Date.now() - lastSentMs)) / 60_000);
      throw new Error(`Cooldown: wait ${waitMin} more minute(s).`);
    }

    // Recipients: host + active joined / attended participants.
    const { data: parts } = await supabaseAdmin
      .from("session_participants")
      .select("user_id, status, moderation_status")
      .eq("session_id", data.sessionId);
    const recipients = new Set<string>([session.host_id]);
    for (const p of parts ?? []) {
      if (p.moderation_status && p.moderation_status !== "active") continue;
      if (p.status !== "joined" && p.status !== "attended") continue;
      if (p.user_id) recipients.add(p.user_id);
    }

    const { title, body } = interpolateTemplate(template, session.title, data.vars ?? {});

    // Stamp every fan-out with the same dedup key per minute so
    // accidental double-taps on the host UI don't double-send.
    const stamp = Math.floor(Date.now() / 60_000);
    const dedup = `host_op:${data.sessionId}:${data.templateKey}:${stamp}`;
    const link = `/sessions/${data.sessionId}`;

    let sentCount = 0;
    let skipped = 0;
    const { enqueueNotification } = await import("@/lib/notify.server");
    for (const uid of recipients) {
      const res = await enqueueNotification({
        userId: uid,
        category: "host_op",
        type: `host_${template.key}`,
        title,
        body,
        link,
        dedupKey: dedup,
        priority: template.priority,
        metadata: {
          session_id: data.sessionId,
          template_key: template.key,
        },
      });
      if (res.sent) sentCount += 1;
      else skipped += 1;
    }

    return {
      sent: sentCount,
      skipped,
      remaining: Math.max(0, MAX_PER_SESSION - (sendBuckets.size + 1)),
      batchKey: dedup,
    };
  });

/**
 * Live delivery counts for a push batch (one `dedup_key` fan-out).
 * Reads `notification_deliveries`; the host UI also subscribes to that
 * table via Supabase Realtime for instant updates.
 */
export const getSessionPushDelivery = createServerFn({ method: "POST" })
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
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session || session.host_id !== userId) throw new Error("Host only");

    const { data: rows } = await supabaseAdmin
      .from("notification_deliveries")
      .select("sent_at, skipped_reason")
      .eq("category", "host_op")
      .eq("dedup_key", data.batch_key)
      // The batch has to belong to the session the caller hosts. batch_key came
      // from the caller and was never bound to session_id, so a host could pass
      // another host's key and read how that host's push performed.
      .like("metadata->>session_id", data.session_id);

    let delivered = 0;
    let failed = 0;
    let skipped = 0;
    for (const r of (rows ?? []) as any[]) {
      if (r.sent_at) delivered += 1;
      else if (r.skipped_reason) skipped += 1;
      else failed += 1;
    }
    return { total: (rows ?? []).length, delivered, failed, skipped };
  });

