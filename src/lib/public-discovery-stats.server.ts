/**
 * 021 FR-003 / FR-004 — ONE public open-session snapshot.
 *
 * Home and /play previously ran separate, unfiltered counts over `sessions`, so
 * the same visitor could see two different "open sessions" figures and both
 * included private, cancelled, completed and already-started rows. This module
 * is the single definition: visibility=public, status in (scheduled, live) and
 * start_at >= the SAME bucketed asOf for every caller.
 *
 * Failure is never rendered as zero: `value` stays null unless the exact count
 * succeeded, and a stale cache entry is labelled `stale`.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { SESSION_QA_POSTGRES_PATTERN } from "@/lib/session-qa";

export type CountState = "ok" | "zero" | "unknown" | "error" | "stale";

export interface OpenSessionSnapshot {
  snapshotId: string;
  definitionVersion: "open-v1";
  asOf: string;
  expiresAt: string;
  scope: "global";
  openSessions: { state: CountState; value: number | null };
}

const DEFINITION_VERSION = "open-v1" as const;
const BUCKET_MS = 60_000;
const TTL_MS = 60_000;
const STALE_MS = 10 * 60_000;

type CacheEntry = { snapshot: OpenSessionSnapshot; staleUntil: number };
const cache = new Map<string, CacheEntry>();

/** Reset hook for tests; production callers never need it. */
export function __resetOpenSessionSnapshotCache() {
  cache.clear();
}

function bucket(asOf: Date): Date {
  return new Date(Math.floor(asOf.getTime() / BUCKET_MS) * BUCKET_MS);
}

export async function getOpenSessionSnapshot(opts?: { asOf?: Date }): Promise<OpenSessionSnapshot> {
  const at = bucket(opts?.asOf ?? new Date());
  const snapshotId = `${DEFINITION_VERSION}:${at.toISOString()}`;
  const hit = cache.get(snapshotId);
  const now = Date.now();
  if (hit && Date.parse(hit.snapshot.expiresAt) > now) return hit.snapshot;

  try {
    const { count, error } = await supabaseAdmin
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .eq("visibility", "public")
      .in("status", ["scheduled", "live"])
      .gte("start_at", at.toISOString());
    if (error) throw new Error(error.message);
    if (typeof count !== "number") throw new Error("count_unavailable");
    const snapshot: OpenSessionSnapshot = {
      snapshotId,
      definitionVersion: DEFINITION_VERSION,
      asOf: at.toISOString(),
      expiresAt: new Date(at.getTime() + TTL_MS).toISOString(),
      scope: "global",
      openSessions: { state: count === 0 ? "zero" : "ok", value: count },
    };
    cache.set(snapshotId, { snapshot, staleUntil: now + STALE_MS });
    return snapshot;
  } catch {
    // Serve a previous successful value for THIS bucket as stale, never as zero.
    if (hit && hit.staleUntil > now) {
      return {
        ...hit.snapshot,
        openSessions: { state: "stale", value: hit.snapshot.openSessions.value },
      };
    }
    return {
      snapshotId,
      definitionVersion: DEFINITION_VERSION,
      asOf: at.toISOString(),
      expiresAt: new Date(at.getTime() + TTL_MS).toISOString(),
      scope: "global",
      openSessions: { state: "error", value: null },
    };
  }
}

/**
 * Spec 036 A90 — the SINGLE validated-session definition for Home and /play.
 * Unlike the active/open discovery count, this counts only ended, public,
 * non-QA sessions with a non-host QR attendance record OR a qualifying
 * submitted review by a genuinely joined player. No host-only/guest claim.
 *
 * The database function is service-only; the public gets only an aggregate.
 * Never show an unknown/error read as zero or mislabel open sessions as verified.
 */
export interface ValidatedSessionSnapshot {
  snapshotId: string;
  definitionVersion: "validated-v1";
  asOf: string;
  expiresAt: string;
  scope: "global";
  validatedSessions: { state: CountState; value: number | null };
}
const validatedCache = new Map<string, { snapshot: ValidatedSessionSnapshot; staleUntil: number }>();
export function __resetValidatedSessionSnapshotCache() {
  validatedCache.clear();
}
export async function getValidatedSessionSnapshot(opts?: { asOf?: Date }): Promise<ValidatedSessionSnapshot> {
  const at = bucket(opts?.asOf ?? new Date());
  const snapshotId = `validated-v1:${at.toISOString()}`;
  const hit = validatedCache.get(snapshotId);
  const now = Date.now();
  if (hit && Date.parse(hit.snapshot.expiresAt) > now) return hit.snapshot;
  try {
    // Use the EXACT shared QA regex from the existing Home definition. There is
    // no client route to this privileged RPC; only this server-side function.
    const { data, error } = await (supabaseAdmin as any)
      .rpc("count_validated_public_sessions", { _qa_regex: SESSION_QA_POSTGRES_PATTERN });
    if (error) throw new Error(error.message);
    if (typeof data !== "number" && typeof data !== "string") throw new Error("validated_count_missing");
    const n = Number(data);
    if (!Number.isSafeInteger(n) || n < 0) throw new Error("validated_count_invalid");
    const snapshot: ValidatedSessionSnapshot = {
      snapshotId,
      definitionVersion: "validated-v1",
      asOf: at.toISOString(),
      expiresAt: new Date(at.getTime() + TTL_MS).toISOString(),
      scope: "global",
      validatedSessions: { state: n === 0 ? "zero" : "ok", value: n },
    };
    validatedCache.set(snapshotId, { snapshot, staleUntil: now + STALE_MS });
    return snapshot;
  } catch (error) {
    console.error("[validated-sessions] aggregate unavailable", error instanceof Error ? error.message : "unknown");
    if (hit && hit.staleUntil > now) {
      return { ...hit.snapshot, validatedSessions: { state: "stale", value: hit.snapshot.validatedSessions.value } };
    }
    return {
      snapshotId,
      definitionVersion: "validated-v1",
      asOf: at.toISOString(),
      expiresAt: new Date(at.getTime() + TTL_MS).toISOString(),
      scope: "global",
      validatedSessions: { state: "error", value: null },
    };
  }
}
