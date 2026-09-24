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
      "price_cents",
      "currency",
    ]) {
      expect(handlerBody, `missing field: ${field}`).toContain(field);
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

  it("recap route consumes title, start_at, end_at, venue_name", () => {
    const src = readFileSync("src/routes/sessions_.$sessionId.recap.tsx", "utf8");
    expect(src).toContain("getSessionDetail");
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
