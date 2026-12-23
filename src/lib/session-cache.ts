import type { QueryClient } from "@tanstack/react-query";

/**
 * Query roots that render session lists, cards, maps and host dashboards.
 *
 * A session row appears in several caches at once (nearby discovery,
 * my-sessions groups, joined ids, the map). After a host edits or cancels a
 * session only invalidating `["session", id]` left `/sessions` showing the old
 * title / 1 of 2 joined state until a manual reload.
 */
export const SESSION_LIST_QUERY_KEYS = [
  ["sessions"],
  ["nearby-sessions"],
  ["my-sessions-grouped"],
  ["my-joined-session-ids"],
  ["nearby-sessions-map"],
  ["session-map-hosted"],
  ["host-dashboard"],
] as const;

type Invalidator = Pick<QueryClient, "invalidateQueries">;

/**
 * Invalidate every session-list cache so lists/maps refetch after a host
 * edit, cancel or delete. Returns when all invalidations are scheduled.
 */
export function invalidateSessionListCaches(qc: Invalidator): Promise<unknown> {
  return Promise.all(
    SESSION_LIST_QUERY_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey: [...queryKey] })),
  );
}
