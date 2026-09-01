/**
 * The flag provider resolved as `live ?? data ?? DEFAULTS`, and DEFAULTS turns
 * every feature ON except a hardcoded few. So a failed flags query re-enabled
 * everything the owner had switched off, and any flag disabled in the database
 * but missing from that list read as enabled until the fetch resolved —
 * `tournaments` is off in production and was absent from the list.
 *
 * A kill switch that fails OPEN is not a kill switch. These lock the fix.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  FEATURE_FLAG_CACHE_KEY,
  FEATURE_FLAG_CACHE_MAX_AGE_MS,
  readFlagCache,
  resolveFlags,
  writeFlagCache,
} from "@/lib/feature-flag-cache";

type Map = Record<string, { enabled: boolean }>;
const ON: Map = { tournaments: { enabled: true } };
const OFF: Map = { tournaments: { enabled: false } };

beforeEach(() => {
  window.localStorage.clear();
});

describe("resolveFlags", () => {
  it("prefers a realtime update over everything else", () => {
    expect(resolveFlags(OFF, ON, ON, ON)).toBe(OFF);
  });

  it("prefers this render's fetch over the remembered map", () => {
    expect(resolveFlags(null, OFF, ON, ON)).toBe(OFF);
  });

  it("KEEPS a disabled feature disabled when the fetch fails", () => {
    // The whole point: `fetched` is undefined because the query threw.
    expect(resolveFlags(null, undefined, OFF, ON)).toBe(OFF);
  });

  it("keeps it disabled while the first fetch is still in flight", () => {
    expect(resolveFlags(null, undefined, OFF, ON).tournaments.enabled).toBe(false);
  });

  it("falls back to defaults only for a browser that has never heard an answer", () => {
    expect(resolveFlags(null, undefined, null, ON)).toBe(ON);
  });
});

describe("flag cache", () => {
  it("round-trips the map the server returned", () => {
    writeFlagCache(OFF);
    expect(readFlagCache<Map>()).toEqual(OFF);
  });

  it("returns null when nothing was ever stored", () => {
    expect(readFlagCache<Map>()).toBeNull();
  });

  it("ignores a map older than the freshness window", () => {
    const now = Date.now();
    writeFlagCache(OFF, now - FEATURE_FLAG_CACHE_MAX_AGE_MS - 1);
    expect(readFlagCache<Map>(now)).toBeNull();
  });

  it("keeps a map inside the freshness window", () => {
    const now = Date.now();
    writeFlagCache(OFF, now - 1000);
    expect(readFlagCache<Map>(now)).toEqual(OFF);
  });

  it("survives corrupted storage instead of throwing", () => {
    window.localStorage.setItem(FEATURE_FLAG_CACHE_KEY, "{not json");
    expect(readFlagCache<Map>()).toBeNull();
  });

  it("survives a storage accessor that throws", () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readFlagCache<Map>()).toBeNull();
    spy.mockRestore();
  });

  it("never lets a write failure reach the caller", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(() => writeFlagCache(OFF)).not.toThrow();
    spy.mockRestore();
  });
});

describe("provider wiring", () => {
  const SRC = readFileSync(resolve(process.cwd(), "src/lib/feature-flags.tsx"), "utf8");

  it("resolves through the cache rather than straight to DEFAULTS", () => {
    expect(SRC).toContain("resolveFlags(live, data, cached, DEFAULTS)");
    expect(SRC).not.toContain("live ?? data ?? DEFAULTS");
  });

  it("stores every successful fetch so there is something to fall back to", () => {
    expect(SRC).toContain("writeFlagCache(map)");
  });

  it("retries a failed flags query instead of giving up", () => {
    expect(SRC).toMatch(/retry:\s*\d+/);
  });

  it("defaults a feature that is off in production to off", () => {
    // Fail-closed means "the default matches production", not "always off".
    // home_store_drops and ai_calls are genuinely off in prod and stay off here
    // — that is the kill-switch property this file exists to protect.
    expect(SRC).toMatch(/DEFAULTS\.home_store_drops\s*=\s*\{[^}]*enabled:\s*false/);
    expect(SRC).toMatch(/DEFAULTS\.ai_calls\s*=\s*\{[^}]*enabled:\s*false/);
  });

  it("defaults a feature that is ON in production to on", () => {
    // Clubs and tournaments are both enabled in the live feature_flags table.
    // DEFAULTS is the last resort in resolveFlags, so it is what a brand-new
    // browser and Googlebot paint first. A false default here rendered
    // COMING SOON over a live feature on ilwirsports.app/clubs.
    expect(SRC).toMatch(/DEFAULTS\.clubs\s*=\s*\{[\s\S]*?enabled:\s*true/);
    expect(SRC).toMatch(/DEFAULTS\.tournaments\s*=\s*\{[\s\S]*?enabled:\s*true/);
  });
});
