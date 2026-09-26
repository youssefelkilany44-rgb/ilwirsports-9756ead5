import type { SupabaseClient } from "@supabase/supabase-js";
import { readForSessionActor } from "@/lib/session-query-actor";

/** Missing/hidden rows and failed requests must never become a zero headcount. */
async function fetchSessionOccupancy(
  client: SupabaseClient<any>,
  sessionIds: string[],
): Promise<Map<string, number>> {
  const ids = [...new Set(sessionIds)];
  const counts = new Map<string, number>();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const { data, error } = await client.rpc("get_session_occupancy", { _session_ids: batch });
    if (error || !Array.isArray(data)) throw new Error("Session capacity is unavailable");
    for (const row of data) {
      if (!batch.includes(row.session_id) || !Number.isSafeInteger(row.joined_count) || row.joined_count < 0) {
        throw new Error("Invalid session capacity response");
      }
      counts.set(row.session_id, row.joined_count);
    }
  }
  return counts;
}

type PendingRead = {
  ids: string[];
  resolve: (counts: Map<string, number>) => void;
  reject: (error: unknown) => void;
};
const pending = new WeakMap<SupabaseClient<any>, Map<string, PendingRead[]>>();

/** Coalesce simultaneous cards, but never cache mutable counts or share clients. */
export function readSessionOccupancy(client: SupabaseClient<any>, ids: string[], actorScope?: string): Promise<Map<string, number>> {
  if (!ids.length) return Promise.resolve(new Map());
  // Server callers already have request-scoped clients. Browser batching must
  // supply the actor scope; never infer authority from a shared client object.
  if (actorScope === undefined) return fetchSessionOccupancy(client, ids);
  return readForSessionActor(actorScope === "guest" ? null : actorScope, () => new Promise<Map<string, number>>((resolve, reject) => {
    const scopes = pending.get(client) ?? new Map<string, PendingRead[]>();
    pending.set(client, scopes);
    const existing = scopes.get(actorScope);
    if (existing) {
      existing.push({ ids, resolve, reject });
      return;
    }
    const batch = [{ ids, resolve, reject }];
    scopes.set(actorScope, batch);
    queueMicrotask(async () => {
      scopes.delete(actorScope);
      if (!scopes.size) pending.delete(client);
      try {
        const counts = await fetchSessionOccupancy(client, batch.flatMap((read) => read.ids));
        for (const read of batch) read.resolve(new Map([...counts].filter(([id]) => read.ids.includes(id))));
      } catch (error) {
        for (const read of batch) read.reject(error);
      }
    });
  }));
}
