import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Step 4 — DB load guards. The reported volumes (~20k activity writes,
 * ~116k trophy checks, ~18k unread-badge queries, ~100k stale activity rows)
 * cannot be re-measured without production DB access (UNVERIFIED counts),
 * but every MECHANISM behind them is pinned in source:
 *
 *  A. Trophy/celebration polling is event-gated: slow polls (≥5min), hidden
 *     tabs back off, and a permission-denied grant stops polling entirely.
 *  B. Unread derivations are subscription + bounded reconciliation: no
 *     setInterval polling in either unread hook; the chats fan-out (2
 *     queries × threads/sessions per trigger, fired by an UNFILTERED
 *     sessions UPDATE) is trailing-debounced with hidden-tab deferral.
 *  C. Presence heartbeat is ≥60s, focused-tab only, auth-gated.
 *  D. Retention cleanup touches telemetry ONLY — audit, security, payment,
 *     membership, XP and notification truth are never named.
 */
const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const LEAGUE_HOST = "src/components/leagues/LeagueSeasonCelebrationsHost.tsx";
const TOURNEY_HOST = "src/components/tournaments/TournamentCelebrationsHost.tsx";
const CHATS_UNREAD = "src/hooks/use-chats-unread-total.ts";
const NOTIF_UNREAD = "src/hooks/use-unread-notifications.ts";
const HEARTBEAT = "src/hooks/use-presence-heartbeat.ts";

describe("celebration polling is event-gated, never hot", () => {
  for (const f of [LEAGUE_HOST, TOURNEY_HOST]) {
    it(`${f.split("/").pop()}: poll interval is minutes, not seconds`, () => {
      const src = read(f);
      const m = src.match(/POLL_MS = (\d[\d_]*)/);
      expect(m, "POLL_MS missing").not.toBeNull();
      expect(Number(m![1].replace(/_/g, ""))).toBeGreaterThanOrEqual(300_000);
    });

    it(`${f.split("/").pop()}: hidden tabs back off instead of polling`, () => {
      const src = read(f);
      expect(src).toMatch(/document\.hidden/);
      expect(src).toMatch(/IDLE_MS/);
    });

    it(`${f.split("/").pop()}: permission-denied stops the loop (empty-table safe)`, () => {
      const src = read(f);
      expect(src).toMatch(/42501/);
      expect(src).toMatch(/permission denied/i);
    });

    it(`${f.split("/").pop()}: no setInterval hot loop`, () => {
      expect(read(f)).not.toMatch(/setInterval/);
    });
  }
});

describe("unread badges reconcile on events, not on timers", () => {
  it("notification unread: seeded counts + realtime hub, zero polling", () => {
    const src = read(NOTIF_UNREAD);
    expect(src).toContain("acquireUserRealtimeHub");
    expect(src).not.toMatch(/setInterval/);
    expect(src).toMatch(/head: true/);
  });

  it("chats unread: realtime-driven with a trailing debounce (fan-out coalesced)", () => {
    const src = read(CHATS_UNREAD);
    expect(src).toContain("createSafeChannel");
    expect(src).not.toMatch(/setInterval/);
    // The sessions UPDATE subscription is necessarily unfiltered (the
    // relevant set is per-user and dynamic) — the debounce is what keeps
    // global update bursts from replaying the 2N fan-out per user.
    expect(src).toMatch(/DEBOUNCE_MS/);
    expect(src).toMatch(/scheduleRefresh/);
    expect(src).toMatch(/hiddenPending|document\.hidden/);
  });
});

describe("presence heartbeat stays lightweight", () => {
  it("ticks at minute scale, focused tabs only, auth-gated", () => {
    const src = read(HEARTBEAT);
    const m = src.match(/HEARTBEAT_MS = (\d[\d_]*)/);
    expect(m).not.toBeNull();
    expect(Number(m![1].replace(/_/g, ""))).toBeGreaterThanOrEqual(60_000);
    expect(src).toMatch(/visibilityState/);
    expect(src).toMatch(/isReady/);
  });
});

describe("retention cleanup is telemetry-only", () => {
  const MIG = "supabase/migrations/20260922092000_telemetry_retention_session_views.sql";

  it("migration exists and prunes session_views with a 180-day bound", () => {
    const src = read(MIG);
    expect(src).toMatch(/delete from public\.session_views/i);
    expect(src).toMatch(/180 days/);
  });

  it("never names audit, security, payment, membership, XP or notification truth", () => {
    // The POLICY header documents the protected tables by name — strip line
    // comments so only executable SQL is checked.
    const src = read(MIG)
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n")
      .toLowerCase();
    for (const table of [
      "payment_audit_logs",
      "payments",
      "orders",
      "xp_events",
      "attendance_audit_log",
      "scan_audit_log",
      "session_qr_scan_attempts",
      "webhook_events",
      "membership_billing_intents",
      "club_memberships",
      "notifications",
      "notification_history",
      "support_threads",
      "user_roles",
      "user_suspensions",
      "client_error_occurrences",
    ]) {
      expect(src, table).not.toContain(table);
    }
  });

  it("prune function is service-role only with a guarded cron schedule", () => {
    const src = read(MIG);
    expect(src).toMatch(/revoke execute on function public\.prune_stale_session_views\(\)/i);
    expect(src).toMatch(/grant execute on function public\.prune_stale_session_views\(\) to service_role/i);
    expect(src).toMatch(/to_regclass\('cron\.job'\)/);
  });
});
