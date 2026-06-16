// Pure helpers for the session chat unread badge.
//
// The goals:
// - On (re)open of a chat, treat the cached messages as the baseline so they
//   don't inflate the unread badge — even if a refetch immediately replays them.
// - Increment the badge by the exact number of truly new messages from other
//   users; never double-count after a re-render or refetch of the same ids.
// - When a message is deleted upstream, drop it from the seen set so its id
//   being removed never gets miscounted as a new message later.
// - Ignore edits (same id, new content) — they don't change the unread count.

export type ChatMsgLite = { id: string; user_id: string | null; kind?: string | null };

/** Mark every message currently in the list as seen. Used on first paint. */
export function seedSeen(
  seen: Set<string>,
  messages: ReadonlyArray<ChatMsgLite>,
): Set<string> {
  seen.clear();
  for (const m of messages) seen.add(m.id);
  return seen;
}

/** Remove ids from `seen` that no longer exist in `messages` (deletes). */
export function pruneDeleted(
  seen: Set<string>,
  messages: ReadonlyArray<ChatMsgLite>,
): string[] {
  const current = new Set(messages.map((m) => m.id));
  const removed: string[] = [];
  for (const id of seen) {
    if (!current.has(id)) {
      seen.delete(id);
      removed.push(id);
    }
  }
  return removed;
}

export type ReconcileResult = {
  /** Messages not previously seen, in order. */
  newMessages: ChatMsgLite[];
  /** How much to add to the unread badge (excludes own messages). */
  unreadDelta: number;
  /** Ids removed from the seen set because the upstream message is gone. */
  removedIds: string[];
};

/**
 * Reconcile the seen set against the latest message list and return how many
 * messages should count toward the unread badge for `meId`.
 *
 * Mutates `seen` in place: prunes deleted ids and adds newly arrived ids.
 */
export function reconcileUnread(
  seen: Set<string>,
  messages: ReadonlyArray<ChatMsgLite>,
  meId: string | null,
): ReconcileResult {
  const removedIds = pruneDeleted(seen, messages);
  const newMessages: ChatMsgLite[] = [];
  for (const m of messages) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      newMessages.push(m);
    }
  }
  // Exclude own messages AND system messages (welcome/payment notices)
  // from the unread badge — they should never inflate the count.
  const unreadDelta = newMessages.filter(
    (m) => m.user_id !== meId && m.kind !== "system",
  ).length;
  return { newMessages, unreadDelta, removedIds };
}
