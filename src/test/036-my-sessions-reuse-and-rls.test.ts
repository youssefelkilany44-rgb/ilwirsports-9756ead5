import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { includeOwnedSessionHistory, scopeMySessionHistory } from "@/lib/sessions-mine-history";
import { sanitizeReusableLineup } from "@/lib/sessions-reuse-lineup";
import {
  SESSION_LIST_COLUMNS,
  SESSION_LIST_WITH_SPORT,
  RELATED_SESSION_LIST_SELECT,
} from "@/lib/sessions-list-projection";

const read = (path: string) => readFileSync(path, "utf8");
const grouped = read("src/lib/sessions-mine.functions.ts");
const legacy = read("src/lib/sessions.functions.ts");
const reuse = read("src/lib/sessions-reuse.functions.ts");
const wizard = read("src/routes/sessions.new.tsx");
const listing = read("src/routes/_tabs.sessions.tsx");

describe("034/036 My Sessions incident — column-level RLS-compatible reads", () => {
  it("does not request any revoked/private session column and keeps required card fields", () => {
    const cols = new Set(SESSION_LIST_COLUMNS.split(","));
    for (const forbidden of ["qr_token", "payment_qr_url", "geofence_m", "recap_text", "series_index"]) {
      expect(cols.has(forbidden)).toBe(false);
    }
    for (const required of ["id","host_id","title","start_at","end_at","status","venue_name","capacity","fee_cents"]) {
      expect(cols.has(required)).toBe(true);
    }
    expect(SESSION_LIST_WITH_SPORT).toContain("sports(name,slug)");
    expect(RELATED_SESSION_LIST_SELECT).toContain("session:session_id(");
  });

  it("uses the safe projection for direct, participant, invite and request embeds", () => {
    expect(grouped).toContain(".select(SESSION_LIST_WITH_SPORT)");
    expect(grouped.match(/RELATED_SESSION_LIST_SELECT/g)?.length).toBeGreaterThanOrEqual(4);
    expect(grouped).not.toContain("session_id(*");
    expect(grouped).not.toContain('.select("*, sports(name,slug)")');
    expect(grouped).toContain('if (hostingError) throw new Error("Could not load hosted sessions. Please retry.");');
    expect(legacy).toContain(".select(SESSION_LIST_WITH_SPORT)");
    expect(legacy).toContain(".select(RELATED_SESSION_LIST_SELECT)");
    expect(grouped).toContain("includeOwnedSessionHistory(completedScoped, completed)");
    expect(grouped).toContain("completed: withBadge(hostedCompletedHistory)");
    expect(grouped).toContain("archived: withBadge(hostedArchivedHistory)");
  });
});

describe("034/036 hosted history — safe session reuse", () => {
  it("keeps owner history visible despite an unavailable membership entitlement", () => {
    const oldHost = { id: "mine", start_at: "2025-01-01", is_host: true };
    const oldJoined = { id: "someone-else", start_at: "2025-01-01", is_host: false };
    const limited = scopeMySessionHistory({
      completed: [oldHost, oldJoined],
      archived: [],
      historyAvailable: false,
      hasFullHistory: false,
      now: Date.parse("2026-11-09T00:00:00Z"),
      historyDays: 30,
    });
    expect(limited.completedScoped).toHaveLength(0);
    expect(includeOwnedSessionHistory(limited.completedScoped, [oldHost, oldJoined])).toEqual([oldHost]);
  });
  it("only lets the authenticated original host read a bounded template", () => {
    expect(reuse).toContain("requireSupabaseAuth");
    expect(reuse).toContain(".eq(\"host_id\", userId)");
    expect(reuse).toContain(".eq(\"id\", data.session_id)");
    expect(reuse).not.toContain(".from(\"session_participants\")");
    expect(reuse).toContain('await import("@/integrations/supabase/client.server")');
    expect(reuse).toContain('.select("payment_qr_url, payment_qr_verified")');
    expect(reuse).toContain('.eq("host_id", userId)');
    expect(reuse).toContain("uri.origin === expected.origin");
    expect(reuse).toContain("manual-payments/");
    expect(reuse).not.toContain('from("session_participants")');
    expect(reuse).toContain('.select("enabled,team_count,formation,teams")');
    expect(reuse).not.toContain('from("session_lineup_spots")');
  });
  it("shows a host-only, past-session reuse action on the history card", () => {
    expect(listing).toContain('isPast && s?.is_host && (');
    expect(listing).toContain('data-testid="reuse-hosted-session"');
    expect(listing).toContain('/sessions/new?reuse=');
  });
  it("copies team labels and formation but never player positions, captains or invitations", () => {
    const input = {
      enabled: true,
      team_count: 3,
      formation: "1-2-1",
      teams: [
        { name: "Green", user_id: "do-not-copy", captain_user_id: "never-copy" },
        { name: "Yellow", participant_ids: ["sensitive"] },
        { name: "White", whatsappUrl: "do-not-copy" },
      ],
      user_id: "do-not-copy",
      whatsappUrl: "do-not-copy",
    };
    const result = sanitizeReusableLineup(input);
    expect(result).toEqual({
      enabled: true,
      teamCount: 3,
      formationName: "1-2-1",
      teamNames: ["Green", "Yellow", "White"],
    });
    expect(JSON.stringify(result)).not.toMatch(/user_id|participant|captain|whatsapp/i);
    expect(sanitizeReusableLineup({ team_count: 20, teams: input.teams })).toBeNull();
    expect(sanitizeReusableLineup(null)).toBeNull();
    expect(wizard).toContain("lineup: source.lineup ?? DEFAULT_TEAMS_LINEUP");
  });
  it("reuses settings but clears dates, player assignments, QR verification and recurrence safely", () => {
    expect(wizard).toContain("getHostedSessionReuseTemplate");
    expect(wizard).toContain('new URLSearchParams(window.location.search).get("reuse")');
    for (const reset of ['start_at: ""','end_at: ""','recurrence_rule: null','payment_qr_url: source.payment_qr_url ?? null','payment_qr_verified: source.payment_qr_verified === true','lineup: source.lineup ?? DEFAULT_TEAMS_LINEUP','host_slot_key: null']) {
      expect(wizard).toContain(reset);
    }
    expect(wizard).toContain("previous bookings and payment records are never carried over");
    expect(wizard).toContain("Keep same QR (recommended)");
    expect(wizard).toContain("Upload a different QR");
    expect(wizard).toContain("Review reused setup");
    expect(wizard).toContain("[0, 1, 2, 3].every((index) => canAdvance(index))");
  });
});
