/**
 * 026 T044 — the read half of the sporting snapshot (MSG-FR-09 / ORL C2).
 *
 * `ai_coach_snapshots` exists (`user_id`, `payload`, `generated_at`) and
 * nothing reads it. This module is the only reader. Generation is owner-gated
 * — it needs a provider and a retention decision — so "there is no snapshot"
 * is a normal state, not an error, and every state here is renderable.
 *
 * Two rules carry the security weight:
 *
 *  1. **The actor is the session.** `resolveActorId` takes the authenticated
 *     id and refuses a request that names anyone else, before any query runs.
 *     Refusing rather than ignoring is deliberate: a caller asking for another
 *     player's snapshot is a signal worth surfacing, not a typo to paper over.
 *  2. **The payload is allowlisted.** A generator added next year can write
 *     whatever it likes; only these keys can ever reach the UI.
 */
import { z } from "zod";

/**
 * The request shape: empty and strict. `user_id` is not a field, so a caller
 * that sends one gets a 400 at the validator rather than a silently ignored
 * key. `resolveActorId` is the second layer, for anything that bypasses it.
 */
export const SNAPSHOT_INPUT_SCHEMA = z.object({}).strict();

/** A snapshot older than this is labelled stale rather than presented as current. */
export const SNAPSHOT_STALE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The only payload keys the UI may see. Chosen to describe *training*, never
 * identity: no names, no contact details, no worship activity.
 */
export const SNAPSHOT_KEYS = [
  "headline",
  "summary",
  "focus",
  "next_action",
  "streak_days",
  "sessions_last_30d",
  "xp_last_30d",
] as const;

export type SnapshotKey = (typeof SNAPSHOT_KEYS)[number];
export type SnapshotData = Partial<Record<SnapshotKey, string | number>>;

export type SnapshotView =
  | { state: "ok"; data: SnapshotData; generatedAt: string }
  | { state: "stale"; data: SnapshotData; generatedAt: string; ageDays: number }
  | { state: "malformed"; reason: string }
  | { state: "none" };

/** The minimal client shape this module needs — keeps the test free of Supabase. */
export type SnapshotReader = {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string,
      ) => {
        maybeSingle: () => Promise<{ data: unknown; error: { message?: string } | null }>;
      };
    };
  };
};

/**
 * Resolve the row owner. `authenticated` comes from the session; `data` is
 * whatever the caller sent. A `user_id` that disagrees is refused.
 */
export function resolveActorId(data: unknown, authenticated: string | null | undefined): string {
  if (!authenticated || typeof authenticated !== "string") {
    throw new Error("Not signed in — a snapshot is only readable for its owner.");
  }
  const requested =
    data && typeof data === "object" ? (data as Record<string, unknown>).user_id : undefined;
  if (typeof requested === "string" && requested && requested !== authenticated) {
    throw new Error(
      "Refused: a snapshot can only be read for the signed-in user, not another user.",
    );
  }
  return authenticated;
}

/** Read the caller's own snapshot. Never throws for a missing row. */
export async function readOwnSnapshot(
  db: SnapshotReader,
  authenticatedUserId: string | null | undefined,
  now: number = Date.now(),
): Promise<SnapshotView> {
  // Refuse before the query, not after: an unauthenticated read must not even
  // reach the database.
  const actor = resolveActorId(undefined, authenticatedUserId);
  const { data, error } = await db
    .from("ai_coach_snapshots")
    .select("user_id, payload, generated_at")
    .eq("user_id", actor)
    .maybeSingle();
  if (error) throw new Error(error.message ?? "snapshot_read_failed");
  return parseSnapshotRow(data, now);
}

/**
 * Turn a raw row into a renderable state. Total: every input produces a
 * state, so a bad row can never blank the card that hosts it.
 */
export function parseSnapshotRow(row: unknown, now: number = Date.now()): SnapshotView {
  if (!row || typeof row !== "object") return { state: "none" };
  const r = row as Record<string, unknown>;

  const generatedAt = typeof r.generated_at === "string" ? r.generated_at : "";
  const generatedMs = Date.parse(generatedAt);
  if (!generatedAt || Number.isNaN(generatedMs)) {
    return { state: "malformed", reason: "Snapshot has no usable generated_at." };
  }

  const payload = r.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { state: "malformed", reason: "Snapshot payload is not an object." };
  }

  const data: SnapshotData = {};
  for (const key of SNAPSHOT_KEYS) {
    const v = (payload as Record<string, unknown>)[key];
    if (typeof v === "string" || typeof v === "number") data[key] = v;
  }
  if (Object.keys(data).length === 0) {
    return { state: "malformed", reason: "Snapshot payload has no known fields." };
  }

  const age = now - generatedMs;
  if (age > SNAPSHOT_STALE_MS) {
    return {
      state: "stale",
      data,
      generatedAt,
      ageDays: Math.floor(age / 86_400_000),
    };
  }
  return { state: "ok", data, generatedAt };
}
