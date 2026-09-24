/**
 * Push audience fail-closed regression tests.
 *
 * The dispatcher must send to ZERO users for null/undefined/malformed/unknown
 * audiences. Only explicitly persisted + validated { type: "all" } or
 * { type: "members" } may produce the all-users sentinel.
 *
 * Tests cover BOTH the canonical resolver contract AND the dispatcher wiring.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { AudienceSchema, isExplicitAllAudience, isTopicAudience, resolveAudienceUserIds } from "@/lib/campaigns.functions";

describe("AudienceSchema — canonical runtime parser", () => {
  it("accepts explicit all", () => {
    const r = AudienceSchema.safeParse({ type: "all" });
    expect(r.success).toBe(true);
  });

  it("accepts explicit members", () => {
    const r = AudienceSchema.safeParse({ type: "members" });
    expect(r.success).toBe(true);
  });

  it("accepts topic with valid name", () => {
    const r = AudienceSchema.safeParse({ type: "topic", topic: "announcements" });
    expect(r.success).toBe(true);
  });

  it("accepts tokens with UUIDs", () => {
    const r = AudienceSchema.safeParse({
      type: "tokens",
      user_ids: ["00000000-0000-0000-0000-000000000001"],
    });
    expect(r.success).toBe(true);
  });

  it("accepts countries", () => {
    const r = AudienceSchema.safeParse({ type: "countries", countries: ["MY"] });
    expect(r.success).toBe(true);
  });

  it("accepts cities", () => {
    const r = AudienceSchema.safeParse({ type: "cities", cities: ["KL"] });
    expect(r.success).toBe(true);
  });

  it("accepts club with UUID", () => {
    const r = AudienceSchema.safeParse({
      type: "club",
      club_id: "00000000-0000-0000-0000-000000000001",
    });
    expect(r.success).toBe(true);
  });

  it("accepts session with UUID", () => {
    const r = AudienceSchema.safeParse({
      type: "session",
      session_id: "00000000-0000-0000-0000-000000000001",
    });
    expect(r.success).toBe(true);
  });

  it("accepts tournament_participants with UUID", () => {
    const r = AudienceSchema.safeParse({
      type: "tournament_participants",
      tournament_id: "00000000-0000-0000-0000-000000000001",
    });
    expect(r.success).toBe(true);
  });

  it("NEGATIVE: rejects null", () => {
    expect(AudienceSchema.safeParse(null).success).toBe(false);
  });

  it("NEGATIVE: rejects undefined", () => {
    expect(AudienceSchema.safeParse(undefined).success).toBe(false);
  });

  it("NEGATIVE: rejects empty object", () => {
    expect(AudienceSchema.safeParse({}).success).toBe(false);
  });

  it("NEGATIVE: rejects unknown type", () => {
    expect(AudienceSchema.safeParse({ type: "broadcast_all" }).success).toBe(false);
  });

  it("NEGATIVE: rejects malformed topic (empty string)", () => {
    expect(AudienceSchema.safeParse({ type: "topic", topic: "" }).success).toBe(false);
  });

  it("NEGATIVE: rejects malformed topic (special chars)", () => {
    expect(AudienceSchema.safeParse({ type: "topic", topic: "hello world!" }).success).toBe(false);
  });

  it("NEGATIVE: rejects tokens with empty array", () => {
    expect(AudienceSchema.safeParse({ type: "tokens", user_ids: [] }).success).toBe(false);
  });

  it("NEGATIVE: rejects tokens with non-UUID", () => {
    expect(AudienceSchema.safeParse({ type: "tokens", user_ids: ["not-a-uuid"] }).success).toBe(false);
  });

  it("NEGATIVE: rejects countries with empty array", () => {
    expect(AudienceSchema.safeParse({ type: "countries", countries: [] }).success).toBe(false);
  });

  it("NEGATIVE: rejects cities with empty array", () => {
    expect(AudienceSchema.safeParse({ type: "cities", cities: [] }).success).toBe(false);
  });

  it("NEGATIVE: rejects club without UUID", () => {
    expect(AudienceSchema.safeParse({ type: "club", club_id: "not-a-uuid" }).success).toBe(false);
  });

  it("NEGATIVE: rejects session without UUID", () => {
    expect(AudienceSchema.safeParse({ type: "session", session_id: "not-a-uuid" }).success).toBe(false);
  });

  it("NEGATIVE: rejects tournament_participants without UUID", () => {
    expect(
      AudienceSchema.safeParse({ type: "tournament_participants", tournament_id: "not-a-uuid" })
        .success,
    ).toBe(false);
  });
});

describe("isExplicitAllAudience — all-users sentinel", () => {
  it("true for type=all", () => {
    expect(isExplicitAllAudience({ type: "all" })).toBe(true);
  });

  it("true for type=members", () => {
    expect(isExplicitAllAudience({ type: "members" })).toBe(true);
  });

  it("NEGATIVE: false for type=topic", () => {
    expect(isExplicitAllAudience({ type: "topic", topic: "x" })).toBe(false);
  });

  it("NEGATIVE: false for type=tokens", () => {
    expect(
      isExplicitAllAudience({ type: "tokens", user_ids: ["00000000-0000-0000-0000-000000000001"] }),
    ).toBe(false);
  });

  it("NEGATIVE: false for null", () => {
    expect(isExplicitAllAudience(null)).toBe(false);
  });

  it("NEGATIVE: false for undefined", () => {
    expect(isExplicitAllAudience(undefined)).toBe(false);
  });
});

describe("isTopicAudience", () => {
  it("true for type=topic", () => {
    expect(isTopicAudience({ type: "topic", topic: "x" })).toBe(true);
  });

  it("NEGATIVE: false for type=all", () => {
    expect(isTopicAudience({ type: "all" })).toBe(false);
  });

  it("NEGATIVE: false for null", () => {
    expect(isTopicAudience(null)).toBe(false);
  });
});

describe("resolveAudienceUserIds — null sentinel contract", () => {
  it("returns null for explicit all (all-users sentinel)", async () => {
    const r = await resolveAudienceUserIds({ type: "all" });
    expect(r).toBeNull();
  });

  it("returns null for explicit members (documented member semantics)", async () => {
    const r = await resolveAudienceUserIds({ type: "members" });
    expect(r).toBeNull();
  });

  it("returns null for topic (handled via FCM topic)", async () => {
    const r = await resolveAudienceUserIds({ type: "topic", topic: "x" });
    expect(r).toBeNull();
  });

  it("returns user_ids array for tokens", async () => {
    const ids = ["00000000-0000-0000-0000-000000000001"];
    const r = await resolveAudienceUserIds({ type: "tokens", user_ids: ids });
    expect(r).toEqual(ids);
  });

  it("NEGATIVE: throws for unknown audience type (fail closed)", async () => {
    await expect(
      resolveAudienceUserIds({ type: "broadcast_all" } as any),
    ).rejects.toThrow("UNKNOWN_AUDIENCE_TYPE");
  });
});

describe("dispatcher source — fail-closed wiring", () => {
  const src = readFileSync("src/routes/api.public.push-dispatch.ts", "utf8");

  it("does NOT convert null audience to { type: 'all' }", () => {
    // The old code had a nullish-coalescing fallback to { type: "all" } which
    // converted a missing audience into a broadcast. This must never reappear
    // as executable code (comments mentioning it are fine).
    const codeOnly = src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(codeOnly).not.toMatch(/audience\s*\?\?\s*\{\s*type:\s*"all"\s*\}/);
    expect(codeOnly).not.toMatch(/audience\s*\?\?\s*\{\s*type:\s*"members"\s*\}/);
  });

  it("parses raw audience through AudienceSchema.safeParse", () => {
    expect(src).toContain("AudienceSchema.safeParse");
  });

  it("FAIL CLOSED: null/parse-failure yields empty userIds", () => {
    // The dispatcher must set userIds = [] when audience is null or parse fails.
    expect(src).toMatch(/if\s*\(!audience\)\s*\{[^}]*userIds\s*=\s*\[\]/);
  });

  it("uses the canonical resolveAudienceUserIds from campaigns.functions", () => {
    expect(src).toContain('from "@/lib/campaigns.functions"');
    expect(src).toContain("resolveAudienceUserIds");
  });

  it("NEGATIVE: does NOT import isExplicitAllAudience as unused security helper", () => {
    // isExplicitAllAudience is used inside campaigns.functions.ts's resolver.
    // The dispatcher should not import it without using it.
    const importLine = src.match(/import\s*\{[^}]*isExplicitAllAudience[^}]*\}/);
    if (importLine) {
      // If imported, it must be used (not dead code).
      const usageCount = (src.match(/isExplicitAllAudience/g) ?? []).length;
      expect(usageCount).toBeGreaterThan(1); // at least 1 import + 1 use
    }
  });

  it("catch block on resolver sets userIds = [] (fail closed)", () => {
    expect(src).toMatch(/catch\s*\{[^}]*userIds\s*=\s*\[\]/);
  });
});
