import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { computeCanonicalReputation } from "@/lib/reputation-compute.server";
import { computeOVR } from "@/lib/stat-meta";

// T057 / FR-024 — the public rating view and the self rating view must read one
// canonical number. Two formulas that both look "about right" are exactly how a
// profile ends up showing 78 to its owner and 74 to everyone else.

function query(result: { data: unknown; error: unknown }) {
  const q: Record<string, any> = {};
  for (const method of ["select", "eq", "gte", "lte", "order", "not"]) {
    q[method] = vi.fn(() => q);
  }
  q.limit = vi.fn().mockResolvedValue(result);
  q.maybeSingle = vi.fn().mockResolvedValue(result);
  return q;
}

/** A fixture with a high ATT and low everything else, so a weighted OVR and a
 *  plain mean cannot coincidentally agree. */
function fixtureClient(now: number) {
  const xp = Array.from({ length: 10 }, (_, i) => ({
    amount: 10,
    reason: "mvp",
    created_at: new Date(now - i * 3_600_000).toISOString(),
  }));
  return {
    from: vi
      .fn()
      .mockReturnValueOnce(query({ data: xp, error: null })) // xp_events (90d)
      .mockReturnValueOnce(query({ data: xp.map((e) => ({ amount: e.amount })), error: null })) // all-time
      .mockReturnValueOnce(query({ data: [], error: null })) // session_participants (90d)
      .mockReturnValueOnce(query({ data: [], error: null })) // today's sessions
      .mockReturnValueOnce(query({ data: { current_days: 0, longest_days: 0 }, error: null })),
  };
}

const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("T057 / FR-024: one canonical OVR for self and public", () => {
  it("the self path and the public path produce the same OVR for the same data", async () => {
    const now = Date.now();
    // The self view (athlete stats) and the public view (radar) call the same
    // compute; drive it twice with an identical fixture and distinct user ids
    // so neither answer can come from the other's cache entry.
    const selfView = await computeCanonicalReputation(fixtureClient(now), "ovr-self", {
      bypassCache: true,
    });
    const publicView = await computeCanonicalReputation(fixtureClient(now), "ovr-public", {
      bypassCache: true,
    });

    expect(publicView.ovr).toBe(selfView.ovr);
    expect(publicView.tier.label).toBe(selfView.tier.label);
    expect(publicView.stats.map((s) => s.value)).toEqual(selfView.stats.map((s) => s.value));
  });

  it("the cache cannot make the two views disagree", async () => {
    const now = Date.now();
    const warm = await computeCanonicalReputation(fixtureClient(now), "ovr-cache", {
      bypassCache: true,
    });
    const fromCache = await computeCanonicalReputation(fixtureClient(now), "ovr-cache");
    const bypassed = await computeCanonicalReputation(fixtureClient(now), "ovr-cache", {
      bypassCache: true,
    });
    expect(fromCache.ovr).toBe(warm.ovr);
    expect(bypassed.ovr).toBe(warm.ovr);
  });

  it("negative control: a plain mean is a different number, so the equality above is not vacuous", async () => {
    const result = await computeCanonicalReputation(fixtureClient(Date.now()), "ovr-control", {
      bypassCache: true,
    });
    const plainMean = Math.round(
      result.stats.reduce((sum, s) => sum + s.value, 0) / result.stats.length,
    );
    // The canonical OVR weights ATT at 1.1; this fixture makes ATT the outlier.
    expect(plainMean).not.toBe(result.ovr);
  });

  it("computeOVR is the only OVR formula: a weighted mean, not a plain mean", () => {
    const stats = [
      { key: "ATT", value: 90 },
      { key: "PAC", value: 20 },
      { key: "STA", value: 20 },
      { key: "ENG", value: 20 },
      { key: "DIS", value: 20 },
      { key: "IMM", value: 20 },
    ];
    expect(computeOVR(stats)).toBe(Math.round((90 * 1.1 + 20 * 5) / 6.1));
    expect(computeOVR(stats)).not.toBe(32); // plain mean would be 31.67 -> 32
  });
});

describe("T057 / FR-024: both surfaces delegate to the canonical compute", () => {
  it("the self view (athlete stats) calls computeCanonicalReputation", () => {
    const src = read("src/lib/athlete-stats.functions.ts");
    expect(src).toContain("computeCanonicalReputation");
    expect(src).toContain("reputation.ovr");
  });

  it("the public view (radar) calls computeCanonicalReputation", () => {
    const src = read("src/lib/reputation-public.functions.ts");
    expect(src).toContain("computeCanonicalReputation");
    expect(src).toContain("reputation.ovr");
  });

  it("neither surface derives an OVR of its own", () => {
    for (const file of [
      "src/lib/athlete-stats.functions.ts",
      "src/lib/reputation-public.functions.ts",
    ]) {
      const src = read(file);
      // A second formula would have to average the stats itself.
      expect(src, `${file} must not recompute the OVR`).not.toMatch(
        /reduce\([^)]*\)\s*\/\s*(?:stats\.)?length/,
      );
    }
  });
});
