import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  latchReadWatermark,
  parseChatChannel,
} from "../lib/chats.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const UUID_A = "11111111-1111-1111-1111-111111111111";

describe("latchReadWatermark — monotonic idempotent latching", () => {
  const NOW = "2026-08-24T12:00:00.000Z";

  it("advances when candidate is newer than current", () => {
    const r = latchReadWatermark("2026-08-24T10:00:00Z", "2026-08-24T11:00:00Z", NOW);
    expect(r.changed).toBe(true);
    expect(r.at).toBe("2026-08-24T11:00:00Z");
  });

  it("never regresses — stale candidate keeps the newer current", () => {
    const r = latchReadWatermark("2026-08-24T11:30:00Z", "2026-08-24T11:00:00Z", NOW);
    expect(r.changed).toBe(false);
    expect(r.at).toBe("2026-08-24T11:30:00Z");
  });

  it("null current always latches", () => {
    const r = latchReadWatermark(null, "2026-08-24T09:00:00Z", NOW);
    expect(r.changed).toBe(true);
    expect(r.at).toBe("2026-08-24T09:00:00Z");
  });

  it("future-dated candidates are clamped to server now (clock-skew guard)", () => {
    const r = latchReadWatermark("2026-08-24T10:00:00Z", "2027-01-01T00:00:00Z", NOW);
    expect(r.changed).toBe(true);
    expect(r.at).toBe(NOW);
  });

  it("same timestamp is a no-op (idempotent)", () => {
    const t = "2026-08-24T11:00:00Z";
    const r = latchReadWatermark(t, t, NOW);
    expect(r.changed).toBe(false);
  });
});

describe("parseChatChannel — channel id protocol", () => {
  it("routes session:<uuid> to session_chat_reads.session_id", () => {
    const c = parseChatChannel(`session:${UUID_A}`);
    expect(c).toEqual({ table: "session_chat_reads", column: "session_id", id: UUID_A });
  });

  it("routes dm:<uuid> to dm_reads.thread_id", () => {
    const c = parseChatChannel(`dm:${UUID_A}`);
    expect(c).toEqual({ table: "dm_reads", column: "thread_id", id: UUID_A });
  });

  it.each(["bogus", "session:not-a-uuid", "group:11111111-1111-1111-1111-111111111111", ""])(
    "rejects malformed channel ids (%s)",
    (id) => {
      expect(parseChatChannel(id as string)).toBeNull();
    },
  );
});

describe("chats.functions.ts — realtime + security wiring", () => {
  const src = read("src/lib/chats.functions.ts");

  it("targets both realtime-published read tables", () => {
    expect(src).toContain('"session_chat_reads"');
    expect(src).toContain('"dm_reads"');
  });

  it("is auth-scoped — caller can only write their own row", () => {
    // user_id comes from the auth middleware context, never from input
    expect(src).toContain("requireSupabaseAuth");
    expect(src).toContain("user_id: userId");
    expect(src).not.toMatch(/user_id:\s*data\./);
  });

  it("verifies DM thread participation before writing", () => {
    expect(src).toContain('"dm_threads"');
    expect(src).toContain("not_a_thread_member");
    expect(src).toContain("user_a");
    expect(src).toContain("user_b");
  });

  it("skips the write entirely on a no-op latch (idempotent)", () => {
    expect(src).toMatch(/if \(!latched\.changed\)/);
    expect(src).toContain("changed: false");
  });

  it("upserts with the composite conflict key so peers receive realtime events", () => {
    expect(src).toMatch(/onConflict: `\$\{chan\.column\},user_id`/);
    // documents the no-polling contract
    expect(src).toMatch(/supabase_realtime|realtime event/i);
  });
});

describe("spatial nearby venues — migration invariants", () => {
  const sql = read("supabase/migrations/20260824210000_spatial_nearby_venues.sql");

  it("signature matches the directive: (p_lat, p_lng, p_radius_km DEFAULT 25)", () => {
    expect(sql).toContain(
      "p_lat double precision,\n  p_lng double precision,\n  p_radius_km double precision DEFAULT 25",
    );
  });

  it("sanitizes inputs: NULL/NaN guards + radius clamp [1,200]", () => {
    expect(sql).toMatch(/p_radius_km,25\),1\),200\)/);
    expect(sql).toContain("NOT IN ('NaN','Infinity','-Infinity')");
    expect(sql).toContain("v.lat IS NOT NULL AND v.lng IS NOT NULL");
  });

  it("bounding box first, exact haversine after (index range scan)", () => {
    expect(sql).toMatch(/BETWEEN p_lat - /);
    expect(sql).toMatch(/6371 \* acos/);
    expect(sql).toMatch(/LEAST\(1\.0, GREATEST\(-1\.0,/); // acos domain clamp
  });

  it("sessions aggregated in one grouped subquery — capped, upcoming, public only", () => {
    expect(sql).toMatch(/LIMIT 8/);
    expect(sql).toMatch(/s\.status = 'scheduled'/);
    expect(sql).toMatch(/s\.visibility = 'public'/);
    expect(sql).toMatch(/s\.start_at > now\(\)/);
  });

  it("hard venue cap and distance filter applied", () => {
    expect(sql).toMatch(/LIMIT 60;/);
    expect(sql).toMatch(/WHERE r\.exact_km <= /);
  });

  it("security definer, pinned search_path, authenticated-only execute", () => {
    expect(sql).toMatch(/SECURITY DEFINER\s*\nSET search_path = public/);
    expect(sql).toMatch(/REVOKE ALL[\s\S]*FROM PUBLIC, anon/);
    expect(sql).toMatch(/GRANT EXECUTE[\s\S]*TO authenticated/);
  });

  it("ships bounding-box support indexes", () => {
    expect(sql).toContain("idx_venues_lat");
    expect(sql).toContain("idx_venues_lng");
  });
});

describe("getNearbyVenuesWithSessions — edge cache integration", () => {
  const src = read("src/lib/venues.functions.ts");

  it("wraps the RPC with the shared 60s edge cache under the VENUES tag", () => {
    expect(src).toContain("EDGE_TAGS.VENUES");
    expect(src).toContain('import("@/lib/edge-cache")');
  });

  it("cache key uses the ~1.1 km grid so nearby bursts share entries", () => {
    expect(src).toMatch(/Math\.round\(n \* 100\) \/ 100/);
  });

  it("input is zod-sanitized before reaching SQL", () => {
    expect(src).toMatch(
      /lat: z\.number\(\)\.min\(-90\)\.max\(90\)/,
    );
    expect(src).toMatch(/radius_km: z\.number\(\)\.min\(1\)\.max\(200\)\.optional\(\)\.default\(25\)/);
  });

  it("fails soft — RPC error returns an explicit error flag, never fake data", () => {
    expect(src).toContain("SPATIAL_RPC_FAILED");
  });

  it("payload is anonymous-safe (nearby fn returns no user columns)", () => {
    // Scope the check to the nearby-venues section only — other functions in
    // this large file legitimately touch participants.
    const nearby = src.slice(src.indexOf("Spatial nearby-venues discovery"));
    expect(nearby).not.toMatch(/host_id|session_participants|email|phone/);
  });
});

describe("edge-cache registry — venues tag present", () => {
  it("EDGE_TAGS.VENUES registered for invalidation sweeps", () => {
    const src = read("src/lib/edge-cache.ts");
    expect(src).toContain('VENUES: "venues:nearby"');
  });
});
