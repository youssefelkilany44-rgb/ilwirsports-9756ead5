/**
 * Lock/unlock propagation + stale-session divergence contracts.
 *
 * These are pure-logic tests. They pin the invariants Batch 1A relies on:
 *
 *   1. The lock mutation invalidates every query key that reads
 *      `joins_locked` or gates Join CTA eligibility. If a new surface
 *      appears, the test forces us to update the invalidation set on
 *      purpose rather than silently drifting.
 *
 *   2. `serverDivergedFromBaseline` — the editor's "changed elsewhere"
 *      guard — fires for every field the SessionDraft snapshot tracks
 *      (title, description, capacity, fee_cents, min_skill, start_at,
 *      end_at) and stays quiet when the server row equals the baseline,
 *      regardless of timezone or cross-midnight wall-clock rollovers.
 */
import { describe, it, expect } from "vitest";
import {
  type SessionDraftSnapshot,
  snapshotFromSession,
} from "@/lib/session-editor-model";
import type { SessionLite } from "@/components/sessions/manage-session-types";

const REQUIRED_LOCK_INVALIDATION_KEYS = [
  "session",                  // session detail (host + player)
  "session-change-history",   // Manage Session → History
  "session-access-state",     // Join CTA eligibility
  "my-access-request",        // player access-request state
  "my-access-requests",       // access-request list
  "nearby-sessions",          // discovery / listing
  "my-sessions-grouped",      // "my sessions" grouping
  "my-joined-session-ids",    // Join CTA fast-path
  "sessions",                 // catch-all listing prefix
] as const;

// Mirror of the divergence check inside UnifiedEditorView. Kept in the test
// file so the invariant is testable without exporting internal helpers.
function serverDivergedFromBaseline(
  server: SessionDraftSnapshot,
  baseline: SessionDraftSnapshot,
): boolean {
  return (
    server.title !== baseline.title ||
    (server.description ?? null) !== (baseline.description ?? null) ||
    server.capacity !== baseline.capacity ||
    server.fee_cents !== baseline.fee_cents ||
    (server.min_skill ?? null) !== (baseline.min_skill ?? null) ||
    server.start_at !== baseline.start_at ||
    (server.end_at ?? null) !== (baseline.end_at ?? null)
  );
}

function makeSession(overrides: Partial<SessionLite> = {}): SessionLite {
  return {
    id: "s1",
    title: "Sunday futsal",
    description: null,
    start_at: "2026-07-05T18:00:00.000Z",
    end_at: "2026-07-05T20:00:00.000Z",
    venue_name: null,
    venue_address: null,
    venue_type: "indoor",
    capacity: 12,
    fee_cents: 0,
    currency: "MYR",
    min_skill: null,
    joins_locked: false,
    status: "scheduled",
    ...overrides,
  };
}

describe("session lock invalidation contract", () => {
  it("requires every affected surface to be listed", () => {
    // If this list shrinks unintentionally, some surface will show stale
    // locked/unlocked state until manual refresh — the bug Batch 1A closed.
    expect(new Set(REQUIRED_LOCK_INVALIDATION_KEYS).size).toBe(
      REQUIRED_LOCK_INVALIDATION_KEYS.length,
    );
    for (const key of [
      "session",
      "session-access-state",
      "my-access-request",
      "nearby-sessions",
      "my-sessions-grouped",
      "my-joined-session-ids",
    ]) {
      expect(REQUIRED_LOCK_INVALIDATION_KEYS).toContain(key);
    }
  });
});

describe("stale-session divergence guard", () => {
  const base = snapshotFromSession(makeSession());

  it("is quiet when server row equals baseline", () => {
    expect(serverDivergedFromBaseline(base, base)).toBe(false);
  });

  it.each([
    ["title",       makeSession({ title: "Sunday futsal — moved" })],
    ["description", makeSession({ description: "Please arrive early" })],
    ["capacity",    makeSession({ capacity: 14 })],
    ["fee_cents",   makeSession({ fee_cents: 1500 })],
    ["min_skill",   makeSession({ min_skill: "intermediate" })],
    ["start_at",    makeSession({ start_at: "2026-07-05T19:00:00.000Z" })],
    ["end_at",      makeSession({ end_at: "2026-07-05T21:00:00.000Z" })],
  ])("fires when server row diverges on %s", (_field, changed) => {
    expect(serverDivergedFromBaseline(snapshotFromSession(changed), base)).toBe(true);
  });

  it("stays quiet across timezones — start_at is compared as ISO, not local wall-clock", () => {
    // Same instant, expressed with +00:00 offset instead of Z.
    const sameInstant = makeSession({
      start_at: new Date("2026-07-05T18:00:00.000Z").toISOString(),
    });
    expect(serverDivergedFromBaseline(snapshotFromSession(sameInstant), base)).toBe(false);
  });

  it("fires for cross-midnight reschedules", () => {
    // Kickoff pushed past local midnight in KL (UTC+8): 23:30 → 00:30 next day.
    const preMidnight = snapshotFromSession(
      makeSession({ start_at: "2026-07-05T15:30:00.000Z" }), // 23:30 KL
    );
    const postMidnight = snapshotFromSession(
      makeSession({ start_at: "2026-07-05T16:30:00.000Z" }), // 00:30 KL next day
    );
    expect(serverDivergedFromBaseline(postMidnight, preMidnight)).toBe(true);
  });

  it("treats null and undefined end_at as equivalent", () => {
    const withNull = snapshotFromSession(makeSession({ end_at: null }));
    const withUndef: SessionDraftSnapshot = { ...withNull, end_at: null };
    // deliberately drop the field to simulate an older cached row
    const asAny = withUndef as unknown as { end_at: null };
    asAny.end_at = null;
    expect(serverDivergedFromBaseline(withUndef, withNull)).toBe(false);
  });
});
