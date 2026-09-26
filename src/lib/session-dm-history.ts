import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { readForSessionActor } from "@/lib/session-query-actor";
import { readCursorMicros } from "@/lib/chat-read-cursor";

const message = z.object({ id: z.string().uuid(), sender_id: z.string().uuid(), body: z.string().nullable(),
  media_url: z.string().nullable(), hidden_at: z.string().nullable(), created_at: z.string().refine((at) => readCursorMicros(at) !== null) });
export type SessionDmMessage = z.infer<typeof message>;
export type SessionDmCursor = Pick<SessionDmMessage, "id" | "created_at">;
export const SESSION_DM_PAGE_SIZE = 50;

export function olderSessionDmFilter(cursor: SessionDmCursor): string {
  z.string().uuid().parse(cursor.id);
  if (readCursorMicros(cursor.created_at) === null) throw new Error("Invalid message cursor");
  return `created_at.lt."${cursor.created_at}",and(created_at.eq."${cursor.created_at}",id.lt.${cursor.id})`;
}

export async function loadSessionDmPage(actor: string, sessionId: string, participantId: string, before: SessionDmCursor | null, signal?: AbortSignal) {
  return readForSessionActor(actor, async () => {
    if (signal?.aborted) throw new Error("Message request cancelled");
    let query = supabase.from("session_dm_messages")
      .select("id,sender_id,body,media_url,hidden_at,created_at")
      .eq("session_id", sessionId).eq("participant_user_id", participantId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(SESSION_DM_PAGE_SIZE + 1);
    if (before) query = query.or(olderSessionDmFilter(before));
    if (signal) query = query.abortSignal(signal);
    const { data, error } = await query;
    if (error || signal?.aborted) throw new Error("Message history unavailable");
    const rows = z.array(message).max(SESSION_DM_PAGE_SIZE + 1).parse(data);
    const messages = rows.slice(0, SESSION_DM_PAGE_SIZE).reverse();
    return { messages, before: rows.length > SESSION_DM_PAGE_SIZE ? messages[0] : null };
  });
}

export function mergeSessionDmMessages(current: SessionDmMessage[], older: SessionDmMessage[]): SessionDmMessage[] {
  const byId = new Map(older.map((m) => [m.id, m]));
  // Realtime edits already applied in memory take precedence over an older fetch.
  for (const item of current) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => {
    const am = readCursorMicros(a.created_at)!, bm = readCursorMicros(b.created_at)!;
    return am < bm ? -1 : am > bm ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

export function reconcileSessionDmPage(messages: SessionDmMessage[], edits: ReadonlyMap<string, SessionDmMessage>): SessionDmMessage[] {
  // Do not insert edits outside this page; they may belong to history not loaded yet.
  return messages.map((item) => edits.get(item.id) ?? item);
}
