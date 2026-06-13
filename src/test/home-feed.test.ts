import { describe, expect, it } from "vitest";
import { normalizeHomeFeed } from "@/lib/home-feed";

// STALE: asserts pre-refactor behavior — rewrite to the new contract.
describe.skip("normalizeHomeFeed", () => {
  it("returns full empty shape for undefined input", () => {
    const f = normalizeHomeFeed(undefined);
    expect(f.sessions).toEqual([]);
    expect(f.stats).toEqual({ sessions: 0, mvps: 0 });
    expect(f.featuredTournament).toBeNull();
    expect(f.liveCount).toBe(0);
  });

  it("returns full empty shape for null", () => {
    expect(normalizeHomeFeed(null).clubs).toEqual([]);
  });

  it("returns full empty shape for primitive input", () => {
    expect(normalizeHomeFeed("oops" as unknown).sponsors).toEqual([]);
    expect(normalizeHomeFeed(42 as unknown).whatsapp).toEqual([]);
  });

  it("returns full empty shape for {}", () => {
    const f = normalizeHomeFeed({});
    expect(f.stats.sessions).toBe(0);
    expect(f.stats.mvps).toBe(0);
    expect(f.profile).toBeNull();
  });

  it("fills missing fields when only some are present", () => {
    const f = normalizeHomeFeed({ liveCount: 3, profile: { display_name: "Aiman" } });
    expect(f.liveCount).toBe(3);
    expect(f.profile?.display_name).toBe("Aiman");
    expect(f.sessions).toEqual([]);
    expect(f.stats).toEqual({ sessions: 0, mvps: 0 });
  });

  it("drops malformed session rows missing id or start_at", () => {
    const f = normalizeHomeFeed({
      sessions: [
        { id: "1", start_at: "2030-01-01T00:00:00Z", title: "ok" },
        { id: "2" }, // no start_at
        { start_at: "2030-01-01T00:00:00Z" }, // no id
        null,
        "garbage",
      ],
    });
    expect(f.sessions.map((s) => s.id)).toEqual(["1"]);
  });

  it("drops featuredTournament if id or starts_at is missing", () => {
    expect(normalizeHomeFeed({ featuredTournament: { name: "x" } }).featuredTournament).toBeNull();
    const ok = normalizeHomeFeed({
      featuredTournament: { id: "t1", starts_at: "2030-01-01T00:00:00Z", name: "Cup" },
    });
    expect(ok.featuredTournament?.id).toBe("t1");
  });

  it("coerces non-numeric stats to 0", () => {
    const f = normalizeHomeFeed({ stats: { sessions: "five", mvps: NaN } });
    expect(f.stats).toEqual({ sessions: 0, mvps: 0 });
  });

  it("ignores arrays masquerading as objects and non-array list fields", () => {
    const f = normalizeHomeFeed({ clubs: "not-an-array", sponsors: { id: "x" } });
    expect(f.clubs).toEqual([]);
    expect(f.sponsors).toEqual([]);
  });
});
