/**
 * Chat read-receipt engine — server-side, idempotent, realtime-first.
 *
 * The realtime path already exists and needs NO polling:
 *   - session chats: `session_chat_reads` is in supabase_realtime; the chat
 *     route subscribes to `*` events filtered by session_id (see
 *     sessions_.$sessionId.chat.tsx) so every peer read lands instantly.
 *   - DM threads: `dm_reads` is in supabase_realtime; use-message-receipts.ts
 *     subscribes by thread_id.
 *
 * What was missing is a SERVER function with monotonic latching. The client
 * previously upserted raw `now()` timestamps from many call sites, which can
 * REGRESS last_read_at when requests race (an older timestamp landing after a
 * newer one). markChatAsRead latches: it only advances the watermark forward,
 * never backward. It also never lets a caller write another user's row.
 *
 * channelId protocol:
 *   "session:<uuid>"  → session_chat_reads (session_id)
 *   "dm:<uuid>"       → dm_reads          (thread_id)
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const ChannelIdInput = z.object({
  channelId: z
    .string()
    .min(3)
    .max(80)
    .regex(/^(session|dm):[0-9a-fA-F-]{36}$/),
  /** Optional client-supplied watermark (ISO). Server clamps to max(now, given). */
  at: z.string().datetime().optional(),
});

/** Pure latch: returns the new watermark given current + candidate + nowIso. */
export function latchReadWatermark(
  current: string | null | undefined,
  candidate: string,
  nowIso: string = new Date().toISOString(),
): { at: string; changed: boolean } {
  const floor = candidate && candidate < nowIso ? candidate : nowIso;
  if (!current || floor > current) return { at: floor, changed: true };
  return { at: current, changed: false };
}

/** Parse "session:<uuid>" / "dm:<uuid>" into table + column + id. */
export function parseChatChannel(
  channelId: string,
): { table: "session_chat_reads" | "dm_reads"; column: "session_id" | "thread_id"; id: string } | null {
  const m = /^(session|dm):([0-9a-fA-F-]{36})$/.exec(channelId);
  if (!m) return null;
  return m[1] === "session"
    ? { table: "session_chat_reads", column: "session_id", id: m[2] }
    : { table: "dm_reads", column: "thread_id", id: m[2] };
}

export type MarkReadResult =
  | { ok: true; channelId: string; last_read_at: string; changed: boolean }
  | { ok: false; error: string };

export const markChatAsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ChannelIdInput.parse(d))
  .handler(async ({ data, context }): Promise<MarkReadResult> => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const chan = parseChatChannel(data.channelId);
    if (!chan) return { ok: false, error: "invalid_channel_id" };

    // Ownership guard for DMs: only the two thread participants may latch a
    // read (threads carry user_a/user_b, no members table). Session reads are
    // RLS-scoped to self rows already; this check keeps the server fn honest
    // even under service-role clients.
    if (chan.table === "dm_reads") {
      const { data: thread, error: threadErr } = await supabase
        .from("dm_threads")
        .select("user_a, user_b")
        .eq("id", chan.id)
        .maybeSingle();
      if (threadErr) return { ok: false, error: "thread_check_failed" };
      if (!thread || (thread.user_a !== userId && thread.user_b !== userId)) {
        return { ok: false, error: "not_a_thread_member" };
      }
    }

    // Read the CURRENT row first so we can latch monotonically.
    let current: string | null = null;
    {
      const q = supabase
        .from(chan.table)
        .select("last_read_at")
        .eq(chan.column, chan.id)
        .eq("user_id", userId)
        .maybeSingle();
      const { data: row, error } = await q;
      if (error) return { ok: false, error: "read_lookup_failed" };
      current = (row as any)?.last_read_at ?? null;
    }

    const latched = latchReadWatermark(current, data.at ?? new Date().toISOString());

    // Idempotent: nothing to write when the watermark doesn't advance.
    if (!latched.changed) {
      return { ok: true, channelId: data.channelId, last_read_at: current!, changed: false };
    }

    const { error: upErr } = await supabase.from(chan.table).upsert(
      {
        [chan.column]: chan.id,
        user_id: userId,
        last_read_at: latched.at,
      },
      { onConflict: `${chan.column},user_id` },
    );
    if (upErr) return { ok: false, error: upErr.message };

    // The upsert fires a realtime event on both tables (already in
    // supabase_realtime), so peers see the receipt instantly — no polling.
    return { ok: true, channelId: data.channelId, last_read_at: latched.at, changed: true };
  });
