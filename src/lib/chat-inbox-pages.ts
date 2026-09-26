import { z } from "zod";
import { readForSessionActor } from "@/lib/session-query-actor";

const nullableText = z.string().nullable();
const session = z.object({
  id: z.string(), title: nullableText, host_id: nullableText,
  start_at: nullableText.optional(), end_at: nullableText.optional(), venue_name: nullableText.optional(),
  status: nullableText.optional(), chat_status: nullableText.optional(),
  chat_read_only: z.boolean().nullable().optional(), chat_locked_at: nullableText.optional(),
});
const row = z.object({
  key: z.string(), kind: z.enum(["direct", "session", "session_dm", "club"]), ref_id: z.string(),
  participant_id: nullableText, peer_id: nullableText, is_host: z.boolean(), title: nullableText,
  avatar_url: nullableText, session: session.nullable(), last_at: nullableText,
  profile: z.object({ display_name: nullableText, username: nullableText, avatar_url: nullableText,
    display_tier: nullableText, is_verified: z.boolean().nullable(), last_seen_at: nullableText }).nullable(),
  last: z.object({ body: z.string().max(480).refine((text) => Array.from(text).length <= 240).nullable(), kind: z.string(), sender_id: nullableText,
    created_at: z.string(), deleted: z.boolean() }).nullable(),
});
const envelope = z.object({ actor_id: z.string(), rows: z.array(row).max(100), next: nullableText });
export type ChatInboxRecord = z.infer<typeof row>;

export function parseInboxPage(value: unknown, actor: string, after: string | null) {
  const page = envelope.parse(value);
  if (page.actor_id !== actor) throw new Error("Inbox account mismatch");
  let previous = after ?? "";
  for (const item of page.rows) {
    const expected = `${item.kind}:${item.ref_id}${item.kind === "session_dm" ? `:${item.participant_id}` : ""}`;
    if (item.key !== expected || item.key <= previous || (item.kind === "session_dm" && !item.participant_id) ||
        (item.kind === "direct" && !item.peer_id) || (item.kind === "session" && !item.session)) throw new Error("Invalid inbox row");
    previous = item.key;
  }
  if (page.next !== null && (!page.rows.length || page.next !== previous)) throw new Error("Invalid inbox cursor");
  return page;
}

type PageRequest = (after: string | null, signal?: AbortSignal) => Promise<unknown>;
/** Fetch thin summaries in bounded pages, not a capped sample of message history. */
export async function loadInboxPages(actor: string, request: PageRequest, signal?: AbortSignal): Promise<ChatInboxRecord[]> {
  const rows: ChatInboxRecord[] = [];
  let cursor: string | null = null;
  do {
    if (signal?.aborted) throw new Error("Inbox request cancelled");
    const raw = await readForSessionActor(actor, () => request(cursor, signal));
    if (signal?.aborted) throw new Error("Inbox request cancelled");
    const page = parseInboxPage(raw, actor, cursor);
    rows.push(...page.rows);
    cursor = page.next;
  } while (cursor !== null);
  return rows;
}
