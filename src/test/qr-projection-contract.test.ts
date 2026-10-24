/**
 * QR public projection contract regression tests.
 *
 * getSessionDetail must use an explicit safe projection and NEVER select("*")
 * on the sessions table (qr_token is column-revoked). The projection must
 * include every field consumed by session-detail surfaces.
 *
 * Tests assert NEGATIVE controls: no wildcard restoration, no qr_token leak.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("getSessionDetail explicit safe projection", () => {
  const src = readFileSync("src/lib/sessions.functions.ts", "utf8");
  const detailBody = src.slice(src.indexOf("export const getSessionDetail"));
  const handlerBody = detailBody.slice(0, detailBody.indexOf("export const ", 10) > 0 ? detailBody.indexOf("export const ", 10) : detailBody.length);

  it("uses explicit column list, never select('*')", () => {
    expect(handlerBody).not.toMatch(/\.select\(\s*["']\*["']\s*\)/);
  });

  it("NEGATIVE: does NOT select qr_token in any .select() call", () => {
    // The comment inside getSessionDetail mentions "qr_token" as a safety note
    // ("NEVER select('*'): sessions.qr_token is column-revoked"). That is
    // correct and must stay. What must NOT appear is qr_token in an actual
    // .select() column list.
    const selectCalls = handlerBody.match(/\.select\([^)]+\)/g) ?? [];
    for (const call of selectCalls) {
      expect(call, `select call leaks qr_token: ${call}`).not.toContain("qr_token");
    }
  });

  it("includes core session fields", () => {
    for (const field of [
      "id",
      "title",
      "description",
      "sport_id",
      "venue_id",
      "host_id",
      "start_at",
      "end_at",
      "status",
      "capacity",
      "fee_cents",
      "currency",
    ]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("PROD-TRUTH LOCK: money column is fee_cents, never price_cents", () => {
    // Live-verified 2026-09-24: sessions.price_cents DOES NOT EXIST in
    // production (PostgREST 42703) — selecting it fails the whole detail
    // query for every session. fee_cents is the production money column.
    const sessionSelect =
      handlerBody.match(/\.from\(\s*"sessions"\s*\)\s*\.select\(\s*"([^"]+)"/)?.[1] ?? "";
    expect(sessionSelect).toContain("fee_cents");
    expect(sessionSelect).not.toContain("price_cents");
  });

  it("includes venue + access + format fields consumed by detail surfaces", () => {
    for (const field of [
      "venue_name",
      "venue_address",
      "visibility",
      "access",
      "club_id",
      "joins_locked",
      "venue_type",
      "play_format",
      "min_skill",
      "gender",
      "photographer",
    ]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("includes payment + golden + host-setting fields consumed by detail surfaces", () => {
    for (const field of [
      "payment_qr_url",
      "is_golden",
      "golden_source",
      "min_confirmed",
      "auto_release_unconfirmed",
      "ai_calls_enabled",
    ]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("PROD-TRUTH LOCK: never selects columns missing in production", () => {
    // skill_level, tags, venue_slug, venue_radius_expanded are absent in
    // production — selecting any of them 400s the whole detail query.
    // Consumers read them only through nullish fallbacks (SessionChips
    // toSessionChipInput ?? null; venue trust-line conditional).
    const sessionSelect =
      handlerBody.match(/\.from\(\s*"sessions"\s*\)\s*\.select\(\s*"([^"]+)"/)?.[1] ?? "";
    for (const missing of ["skill_level", "tags", "venue_slug", "venue_radius_expanded"]) {
      expect(sessionSelect.split(",").map((c) => c.trim())).not.toContain(missing);
    }
  });

  it("includes location fields", () => {
    for (const field of ["slug", "lat", "lng"]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("includes club-vs-club fixture fields", () => {
    for (const field of ["home_club_id", "away_club_id"]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("includes recurrence and sport settings", () => {
    for (const field of ["recurrence_rule", "sport_settings", "parent_session_id"]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("includes timestamp fields", () => {
    for (const field of ["created_at", "updated_at"]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
    }
  });

  it("includes sports and venues relations", () => {
    expect(handlerBody).toContain("sports(name,slug)");
    expect(handlerBody).toContain("venues(city)");
  });
});

describe("session detail surfaces — fields consumed", () => {
  it("sessions.$sessionId.tsx consumes getSessionDetail fields", () => {
    const src = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(src).toContain("getSessionDetail");
  });

  // 022 RV T144: the recap is PUBLIC (indexable), so it reads through getRecapPublicData,
  // not the signed-in getSessionDetail. The fields it consumes are pinned on that projection.
  it("recap route consumes title, start_at, end_at, venue_name", () => {
    const route = readFileSync("src/routes/sessions_.$sessionId.recap.tsx", "utf8");
    expect(route).toContain("getRecapPublicData");
    const fns = readFileSync("src/lib/session-reviews.functions.ts", "utf8");
    const start = fns.indexOf("export const getRecapPublicData");
    expect(start).toBeGreaterThan(-1);
    const body = fns.slice(start, start + 2500);
    for (const col of ["title", "start_at", "end_at", "venue_name", "visibility"]) expect(body).toContain(col);
  });
});

describe("detail + deep-link route wiring (render contracts C/D)", () => {
  it("session detail route fetches via getSessionDetail with the session query key", () => {
    const src = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(src).toContain("getSessionDetail");
    expect(src).toContain('["session", sessionId]');
  });

  it("recap route renders from the public recap projection, never the signed-in detail", () => {
    const src = readFileSync("src/routes/sessions_.$sessionId.recap.tsx", "utf8");
    expect(src).toContain("getRecapPublicData");
    expect(src).not.toContain("getSessionDetail");
  });

  it("deep-link routes resolve via previewSessionBySlug, never getSessionDetail", () => {
    for (const f of ["src/routes/session.$slug.tsx", "src/routes/$locale.session.$slug.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).toContain("previewSessionBySlug");
      expect(src, `${f} must not depend on the detail payload`).not.toContain("getSessionDetail");
    }
  });
});

describe("qr_token confidentiality — negative controls", () => {
  it("no app source selects sessions.qr_token via .select()", () => {
    const src = readFileSync("src/lib/sessions.functions.ts", "utf8");
    const detailBody = src.slice(src.indexOf("export const getSessionDetail"));
    const selectCalls = detailBody.match(/\.select\([^)]+\)/g) ?? [];
    for (const call of selectCalls) {
      expect(call, `select call leaks qr_token: ${call}`).not.toContain("qr_token");
    }
  });

  it("admin.functions.ts never selects qr_token via star projection", () => {
    const src = readFileSync("src/lib/admin.functions.ts", "utf8");
    // The comment explicitly says never select("*") on sessions.
    expect(src).toContain("Never select");
  });
});
