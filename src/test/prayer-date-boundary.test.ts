/**
 * DEF-07 — prayer date/timezone boundary.
 *
 * Production defect: the Deen schedule anchor and the reminder latch used
 * `new Date().toISOString().slice(0, 10)` — a UTC date. At 00:05 in Kuala
 * Lumpur that is still YESTERDAY, so for ~8h every morning the app fetched
 * yesterday's timetable (and cached it under yesterday's key) and the
 * once-per-day reminder latch flipped at 08:00 MYT instead of midnight.
 *
 * Fix: `browserLocalDateKey` anchors on the device IANA zone through the
 * same `localDateInTz` primitive the server composer uses (client/server
 * consistency). No hard-coded KL: the zone is explicit or device-derived,
 * with a UTC fail-closed fallback. The prayer-log day (todayIso, server)
 * already follows the client-supplied zone and is pinned by
 * time-zone-client-boundary tests.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { browserLocalDateKey, deviceTimeZone, localDateInTz } from "@/lib/time-zone";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

describe("DEF-07 prayer date boundary", () => {
  it("Malaysia 00:05 keys TODAY, not yesterday (the production fault)", () => {
    // 2026-09-22 00:05 MYT == 2026-09-21 16:05 UTC.
    const atMyMidnight = new Date("2026-09-21T16:05:00.000Z");
    expect(atMyMidnight.toISOString().slice(0, 10)).toBe("2026-09-21"); // old fault
    expect(browserLocalDateKey(atMyMidnight, "Asia/Kuala_Lumpur")).toBe("2026-09-22");
  });

  it("Malaysia Fajr window stays on the same calendar day", () => {
    // 05:58 MYT == 21:58 UTC previous day.
    expect(browserLocalDateKey(new Date("2026-09-21T21:58:00.000Z"), "Asia/Kuala_Lumpur")).toBe(
      "2026-09-22",
    );
  });

  it("Malaysia 23:55 stays on today", () => {
    expect(browserLocalDateKey(new Date("2026-09-22T15:55:00.000Z"), "Asia/Kuala_Lumpur")).toBe(
      "2026-09-22",
    );
  });

  it("UTC user agrees with the UTC slice (no behavior change at +0)", () => {
    const at = new Date("2026-09-22T00:05:00.000Z");
    expect(browserLocalDateKey(at, "UTC")).toBe(at.toISOString().slice(0, 10));
  });

  it("DST zone honors the in-force offset (summer EDT vs winter EST)", () => {
    // 03:30 UTC 1 Jul == 23:30 EDT 30 Jun.
    expect(browserLocalDateKey(new Date("2026-07-01T03:30:00.000Z"), "America/New_York")).toBe(
      "2026-06-30",
    );
    // 04:30 UTC 1 Jan == 23:30 EST 31 Dec.
    expect(browserLocalDateKey(new Date("2026-01-01T04:30:00.000Z"), "America/New_York")).toBe(
      "2025-12-31",
    );
  });

  it("missing timezone falls back to the device zone without throwing", () => {
    for (const tz of [null, undefined, ""]) {
      expect(() => browserLocalDateKey(new Date(), tz)).not.toThrow();
      expect(browserLocalDateKey(new Date(), tz)).toMatch(YMD);
    }
  });

  it("invalid timezone fails closed (valid shape, never throws, never leaks input)", () => {
    for (const tz of ["Mars/Olympus", "GMT+8", "KL", "Asia__Kuala__Lumpur", "../etc"]) {
      let out = "";
      expect(() => (out = browserLocalDateKey(new Date("2026-09-21T16:05:00Z"), tz))).not.toThrow();
      expect(out).toMatch(YMD);
    }
  });

  it("is pure and SSR-safe (no window/document access)", () => {
    const src = readFileSync(join(__dirname, "..", "lib", "time-zone.ts"), "utf8");
    expect(src).not.toContain("window.");
    expect(src).not.toContain("document.");
    expect(browserLocalDateKey(new Date("2026-09-21T16:05:00Z"), "Asia/Singapore")).toBe(
      "2026-09-22",
    );
  });

  it("client/server consistency: same primitive the server composer uses", () => {
    const at = new Date("2026-09-21T16:05:00.000Z");
    for (const tz of ["Asia/Kuala_Lumpur", "Asia/Singapore", "Europe/Istanbul", "UTC"]) {
      expect(browserLocalDateKey(at, tz)).toBe(localDateInTz(at, tz));
    }
  });

  it("deviceTimeZone never throws and always yields a usable zone", () => {
    const tz = deviceTimeZone();
    expect(typeof tz).toBe("string");
    expect(browserLocalDateKey(new Date(), tz)).toMatch(YMD);
  });

  it("Deen tab anchors schedule key + reminder latch on the local key, not UTC", () => {
    const deen = readFileSync(join(__dirname, "..", "routes", "_tabs.deen.tsx"), "utf8");
    expect(deen).toContain("browserLocalDateKey");
    expect(deen).not.toContain("const localDateKey = new Date().toISOString().slice(0, 10)");
    expect(deen).not.toContain("const today = new Date().toISOString().slice(0, 10)");
  });

  it("canonical helper defaults to the local key (explicit instants keep UTC-slice semantics)", () => {
    const helper = readFileSync(join(__dirname, "..", "lib", "prayer-canonical.ts"), "utf8");
    expect(helper).toContain("browserLocalDateKey(validRef)");
  });
});
