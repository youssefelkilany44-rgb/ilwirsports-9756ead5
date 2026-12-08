import { describe, it, expect, vi } from "vitest";
import {
  SEED_MATRIX, planHarvest, parseHarvestMarkets, DEFAULT_HARVEST_MARKETS, seedsPerRun,
} from "@/lib/article-keyword-seeds";
import { screenSuggestions, parseSuggestions, suggestUrl, harvestPlan } from "@/lib/article-keyword-harvest";
import {
  pickAutocompleteEditorialTopic, autocompleteTopicsEnabled,
} from "@/lib/article-editorial-autocomplete-policy";
import { EDITORIAL_TOPICS } from "@/lib/article-editorial-autopilot-policy";

const row = (query: string, key = "ac:0123456789abcdef01") => ({
  topic_key: key, keywords: [query], last_action: "autocomplete_observed", checked_at: new Date().toISOString(),
});

describe("keyword screening", () => {
  it("drops PII, URLs, prices and venue intent, keeps educational sport queries", () => {
    const kept = screenSuggestions([
      "futsal rotation guide",
      "futsal contact me@example.com",
      "futsal https://x.example",
      "futsal call 0123456789",
      "futsal court price",
      "badminton near me",
      "best padel venue kl",
      "weather today",
      "ab",
    ]);
    expect(kept).toEqual(["futsal rotation guide"]);
  });
  it("dedupes case and spacing", () => {
    expect(screenSuggestions(["Futsal  Rotation Guide", "futsal rotation guide"])).toHaveLength(1);
  });
  it("parses the tuple payload and rejects junk", () => {
    expect(parseSuggestions(["q", ["a", 3, "b"]])).toEqual(["a", "b"]);
    expect(parseSuggestions({})).toEqual([]);
  });
  it("encodes market and seed in the URL", () => {
    const u = suggestUrl("futsal kl & co", { gl: "my", hl: "ms" });
    expect(u).toContain("gl=my");
    expect(u).toContain("hl=ms");
    expect(u).toContain("q=futsal%20kl%20%26%20co");
  });
});

describe("seed rotation", () => {
  it("rotates through the full matrix inside a 2-day window", () => {
    const seen = new Set<string>();
    for (let d = 100; d < 102; d++) planHarvest(d, 40).forEach((p) => seen.add(p.seed));
    // Matrix is 47 prefix seeds after the 2026-12-09 sport x city alignment
    // (QA diagnosis: badminton pairs with Petaling Jaya only, and padel/
    // pickleball/basketball are held out of Kuala Lumpur); 40/day covers
    // all 47 in two days.
    expect(seen.size).toBe(SEED_MATRIX.length);
    expect(SEED_MATRIX.length).toBe(47);
  });
  it("aligns sport x city pairs to places with real clubs/sessions", () => {
    // Badminton: only the non-city context and Petaling Jaya.
    expect(SEED_MATRIX).toContain("badminton malaysia");
    expect(SEED_MATRIX).toContain("badminton petaling jaya");
    expect(SEED_MATRIX).not.toContain("badminton kuala lumpur");
    expect(SEED_MATRIX).not.toContain("badminton subang");
    expect(SEED_MATRIX).not.toContain("badminton penang");
    expect(SEED_MATRIX).not.toContain("badminton johor bahru");
    // Padel/pickleball/basketball: held out of Kuala Lumpur until real
    // clubs/sessions exist there; other contexts stand.
    for (const sport of ["padel", "pickleball", "basketball"]) {
      expect(SEED_MATRIX).not.toContain(`${sport} kuala lumpur`);
      expect(SEED_MATRIX).toContain(`${sport} malaysia`);
    }
  });
  it("uses autocomplete-friendly prefix shapes (live-verified 2026-12-07)", () => {
    // Long-tail "sport + city + intent" phrases return [] from Google suggest;
    // every seed must stay a short prefix.
    expect(SEED_MATRIX).toContain("futsal malaysia");
    expect(SEED_MATRIX).toContain("how to organize futsal");
    expect(SEED_MATRIX).toContain("badminton for beginners");
    expect(SEED_MATRIX).toContain("padel kit");
    for (const seed of SEED_MATRIX) {
      expect(seed.split(" ").length).toBeLessThanOrEqual(4);
    }
  });
  it("splits a run across all default markets", () => {
    const markets = new Set(planHarvest(7, 40).map((p) => p.market.gl + p.market.hl));
    expect(markets.size).toBe(DEFAULT_HARVEST_MARKETS.length);
  });
  it("env overrides parse safely", () => {
    expect(parseHarvestMarkets(undefined)).toBe(DEFAULT_HARVEST_MARKETS);
    expect(parseHarvestMarkets("not json")).toBe(DEFAULT_HARVEST_MARKETS);
    expect(parseHarvestMarkets('[{"gl":"my","hl":"en"}]')).toEqual([{ gl: "my", hl: "en" }]);
    expect(seedsPerRun("500")).toBe(120);
    expect(seedsPerRun("x")).toBe(40);
  });
  it("fails closed per seed and tags the market", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ["q", ["futsal rotation guide"]] })
      .mockRejectedValueOnce(new Error("net"));
    const out = await harvestPlan(
      [{ seed: "a", market: { gl: "sg", hl: "en" } }, { seed: "b", market: { gl: "my", hl: "en" } }],
      fetchFn as never, async () => undefined,
    );
    expect(out.failedSeeds).toBe(1);
    expect(out.signals).toHaveLength(1);
    expect(out.signals[0]).toMatchObject({ source: "google_autocomplete", impressions: 0, market: { gl: "sg" } });
    // Per-seed outcomes keep a quiet or failing harvest diagnosable.
    expect(out.outcomes).toEqual([
      { seed: "a", gl: "sg", raw: 1, kept: 1 },
      { seed: "b", gl: "my", raw: 0, kept: 0, error: "net" },
    ]);
  });
});

describe("autocomplete topic policy", () => {
  it("returns null on empty memory", () => {
    expect(pickAutocompleteEditorialTopic([], [])).toBeNull();
  });
  it("builds a safe candidate: hashed slug, fixed title, source-pack links only", () => {
    const t = pickAutocompleteEditorialTopic([], [row("futsal rotation tips for new players")])!;
    expect(t).not.toBeNull();
    expect(t.slug).toMatch(/^futsal-ac-rotation-[a-z0-9]+$/);
    expect(t.slug.length).toBeLessThanOrEqual(64);
    expect(t.title).toBe("Futsal: Fair Player Rotation and Rest for Community Players");
    expect(t.sourceTrigger).toBe("google_autocomplete");
    expect(t.searchImpressions).toBe(0);
    expect(JSON.stringify(t)).not.toMatch(/new players/);
    const pack = EDITORIAL_TOPICS.find((x) => x.sport === "futsal")!;
    expect(t.links).toEqual([...pack.links]);
  });
  it("slug is unique against inventory and overlapping titles are skipped", () => {
    const first = pickAutocompleteEditorialTopic([], [row("futsal rotation tips")])!;
    expect(pickAutocompleteEditorialTopic([{ slug: first.slug, title: "x" }], [row("futsal rotation tips")])).toBeNull();
    expect(pickAutocompleteEditorialTopic([{ slug: "other", title: first.title }], [row("futsal rotation tips")])).toBeNull();
  });
  it("skips unsafe, forbidden and wrong-action rows", () => {
    expect(pickAutocompleteEditorialTopic([], [row("futsal rotation price")])).toBeNull();
    expect(pickAutocompleteEditorialTopic([], [{ ...row("futsal rotation tips"), last_action: "other" }])).toBeNull();
  });
  it("flag is off unless exactly 1", () => {
    expect(autocompleteTopicsEnabled({})).toBe(false);
    expect(autocompleteTopicsEnabled({ ILWIR_AUTOCOMPLETE_TOPICS_ENABLED: "true" })).toBe(false);
    expect(autocompleteTopicsEnabled({ ILWIR_AUTOCOMPLETE_TOPICS_ENABLED: "1" })).toBe(true);
  });
  it("maps observed demand onto the widened facet bank", () => {
    const t = pickAutocompleteEditorialTopic([], [row("badminton warm up tips")])!;
    expect(t.slug).toMatch(/^badminton-ac-warmup-[a-z0-9]+$/);
    expect(t.title).toBe("Badminton: Gentle Warm-Up and Cool-Down Routine for Community Players");
    expect(t.sourceTrigger).toBe("google_autocomplete");
  });
});

describe("tick wiring", () => {
  async function run(flag: string | undefined) {
    const { runEditorialPublishingTick } = await import("@/lib/article-editorial-autopilot.server");
    const tables: string[] = [];
    const inventory = EDITORIAL_TOPICS.map((t) => ({ slug: t.slug, title: t.title }));
    const chain = (table: string) => {
      const q: any = {
        select: () => q, order: () => q, limit: () => q, eq: () => q, gte: () => q,
        then: (res: any) => res({ data: table === "articles" ? inventory : [], error: null }),
      };
      return q;
    };
    const db = { from: (t: string) => { tables.push(t); return chain(t); } };
    const out = await runEditorialPublishingTick(db as never, {
      ILWIR_AGENT_EDITORIAL_DAILY_LIMIT: "5", LOVABLE_API_KEY: "k",
      ...(flag ? { ILWIR_AUTOCOMPLETE_TOPICS_ENABLED: flag } : {}),
    }, vi.fn() as never);
    return { out, tables };
  }
  it("flag off: no article_agent_memory read", async () => {
    const { out, tables } = await run(undefined);
    expect(out.state).toBe("no_new_topic");
    expect(tables).not.toContain("article_agent_memory");
  });
  it("flag on: reads memory, still null when empty", async () => {
    const { out, tables } = await run("1");
    expect(out.state).toBe("no_new_topic");
    expect(tables).toContain("article_agent_memory");
  });
});
