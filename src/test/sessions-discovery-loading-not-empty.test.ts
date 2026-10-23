/**
 * 2026-10-12, live: the SSR HTML of /sessions said "No sessions in your area
 * yet" to every visitor and crawler (the nearby query is disabled until auth
 * resolves, and a disabled query reports isLoading=false), then the client
 * drew skeletons: React #418, and a false empty state for Google.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isDiscoveryLoading } from "@/routes/_tabs.sessions";

describe("/sessions: unresolved auth is loading, never 'no sessions'", () => {
  it("auth unresolved (SSR, first paint) counts as loading", () => {
    expect(isDiscoveryLoading(false, undefined)).toBe(true);
  });
  it("NEGATIVE CONTROL: resolved guest with a settled empty result is not loading", () => {
    expect(isDiscoveryLoading(false, null)).toBe(false);
    expect(isDiscoveryLoading(false, "u-1")).toBe(false);
  });
  it("a fetch in flight is loading", () => {
    expect(isDiscoveryLoading(true, null)).toBe(true);
  });
  it("the list and the empty-state branch are fed by the helper", () => {
    const src = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
    // 022 W5: the list reads the deferred tab, the same one that feeds displayList.
    expect(src).toMatch(/isLoading=\{isDiscoveryLoading\(deferredIsMineTab \? groupedLoading : isLoading, viewerId\)\}/);
    expect(src).toMatch(/!isMineTab && !discoveryLoading && displayList\.length > 0/);
  });
});
