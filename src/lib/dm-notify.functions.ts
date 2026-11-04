/**
 * Server function fired by the DM composer after a successful
 * `dm_messages.insert`. It resolves the recipient from the thread,
 * checks `user_presence` for recent activity, and — only when the
 * recipient is NOT actively online — dispatches a `messages` push
 * through `notifyUsers` (which writes the `notification_history` row
 * and pushes FCM, gated by per-user prefs).
 *
 * Never throws into the caller. The DM send path is the source of truth;
 * this is best-effort fan-out only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const ACTIVE_PRESENCE_WINDOW_MS = 60_000; // 60s

export const notifyDmRecipient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { thread_id: string; preview?: string | null; message_id?: string | null }) =>
    z
      .object({
        thread_id: z.string().uuid(),
        preview: z.string().max(240).optional().nullable(),
        message_id: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: thread, error: tErr } = await supabaseAdmin
      .from("dm_threads")
      .select("user_a, user_b")
      .eq("id", data.thread_id)
      .maybeSingle();
    if (tErr || !thread) return { ok: false, reason: "thread_not_found" } as const;
    if ((thread.user_a as string) !== userId && (thread.user_b as string) !== userId) {
      return { ok: false, reason: "thread_not_found" } as const;
    }
    const recipient =
      (thread.user_a as string) === userId ? (thread.user_b as string) : (thread.user_a as string);
    if (!recipient || recipient === userId) {
      return { ok: false, reason: "no_recipient" } as const;
    }

    // Presence check — skip push when the recipient is actively online and
    // already seeing the realtime message via the open chat.
    // Only alert for a real message this user just sent in this thread; the
    // preview is derived from the stored message, never the request body.
    if (!data.message_id) return { ok: false, reason: "no_message" } as const;
    const { data: msgRow } = await supabaseAdmin
      .from("dm_messages")
      .select("body, kind, sender_id, thread_id, deleted_at")
      .eq("id", data.message_id)
      .maybeSingle();
    if (
      !msgRow ||
      (msgRow as any).sender_id !== userId ||
      (msgRow as any).thread_id !== data.thread_id ||
      (msgRow as any).deleted_at
    ) {
      return { ok: false, reason: "no_message" } as const;
    }
    const k = (msgRow as any).kind as string;
    const derivedPreview =
      k === "image" ? "📷 Photo" : k === "voice" ? "🎙 Voice message" : ((msgRow as any).body as string | null) ?? null;

    const { data: presence } = await supabaseAdmin
      .from("user_presence")
      .select("last_seen_at, status")
      .eq("user_id", recipient)
      .maybeSingle();
    const lastSeen = (presence as any)?.last_seen_at as string | null | undefined;
    const isActive =
      lastSeen &&
      Date.now() - new Date(lastSeen).getTime() < ACTIVE_PRESENCE_WINDOW_MS &&
      (presence as any)?.status !== "away";
    if (isActive) {
      return { ok: true, skipped: "recipient_active" } as const;
    }

    const { data: sender } = await supabaseAdmin
      .from("profiles")
      .select("display_name, username")
      .eq("id", userId)
      .maybeSingle();
    const senderName = (sender as any)?.display_name ?? (sender as any)?.username ?? "New message";

    const { notifyUsers } = await import("@/lib/notify.server");
    const result = await notifyUsers({
      userIds: [recipient],
      category: "messages",
      title: senderName,
      body: (derivedPreview ?? "Sent you a message").slice(0, 200),
      url: `/dm/${userId}`,
      source: "dm.notifyDmRecipient",
      dedupeKey: data.message_id ? `dm:${data.thread_id}:${data.message_id}` : null,
    });
    return { ok: result.ok, pushed: result.pushed, history: result.history } as const;
  });
