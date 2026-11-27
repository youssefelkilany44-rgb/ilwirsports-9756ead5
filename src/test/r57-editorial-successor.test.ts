// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  EDITORIAL_TOPICS,
  editorialGuideGate,
  normalizeEditorialSeoMetadata,
  pickEditorialTopic,
  type GeneratedGuide,
} from "@/lib/article-editorial-autopilot-policy";
import { parseEditorialGatewayCompletion } from "@/lib/article-editorial-gateway-response";

const topic = EDITORIAL_TOPICS.find((t) => t.slug === "football-mixed-ability-position-sharing")!;
const body =
  Array.from({ length: 9 }, (_, i) =>
    [
      "## Practical stage " + i,
      ...Array.from(
        { length: 5 },
        (_, j) =>
          "This explicitly hypothetical worked example " +
          i +
          "-" +
          j +
          " describes a decision for social football organizers. A useful checklist helps players compare role preferences, fair rotation, communication and turn taking without assuming a specific venue, roster, price, or outcome. Ask the group how to share responsibilities and adapt the plan to their needs.",
      ),
    ].join("\n\n"),
  ).join("\n\n") +
  "\n\n[Find sessions](/sessions), [Browse clubs](/clubs), [Football in Kuala Lumpur](/football-kuala-lumpur).";
const draft: GeneratedGuide = {
  excerpt:
    "A practical explanation of hypothetical position-sharing choices for organizers. ".repeat(6),
  seo_title:
    "A detailed introduction to planning responsible and respectful football position rotation with mixed ability social teams",
  meta_description:
    "An adaptable guide to player roles, volunteer choices, captain communication, fair rotations, and feedback when preparing a social football match. Practical example and adaptable checklist.",
  body_md: body,
  faq: Array.from({ length: 4 }, (_, i) => ({
    q: "What about option " + i + "?",
    a: "Invite each player to choose a role and explain the hypothetical alternatives before agreeing on the next rotation.",
  })),
};

describe("R57: unique R210 and R235 editorial successor behavior", () => {
  it("prioritizes all remaining curated football/futsal intents and falls back without repetition", () => {
    const focus = EDITORIAL_TOPICS.filter((t) => ["football", "futsal"].includes(t.sport));
    expect(pickEditorialTopic([])?.slug).toBe(focus[0].slug);
    const owned = focus.map((t) => ({ slug: t.slug, title: t.title }));
    const fallback = pickEditorialTopic(owned);
    expect(fallback).not.toBeNull();
    expect(["football", "futsal"]).not.toContain(fallback!.sport);
    expect(
      pickEditorialTopic(EDITORIAL_TOPICS.map((t) => ({ slug: t.slug, title: t.title }))),
    ).toBeNull();
    const engine = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");
    expect(engine).toMatch(
      /pickGscEditorialTopic\(searchSignals\.keywords, inventory\)[\s\S]*?\?\? pickEditorialTopic\(inventory\)/,
    );
  });
  it("normalizes only metadata following strict parsing and keeps prose and FAQ exactly", () => {
    const parsed = parseEditorialGatewayCompletion({
      choices: [{ finish_reason: "stop", message: { content: JSON.stringify(draft) } }],
    });
    expect(editorialGuideGate(topic, parsed)).toContain("invalid_seo_metadata");
    const { guide, normalizedFields } = normalizeEditorialSeoMetadata(topic, parsed);
    expect(normalizedFields).toEqual(["excerpt", "seo_title", "meta_description"]);
    expect(guide.excerpt.length).toBeLessThanOrEqual(280);
    expect(guide.seo_title).toBe(topic.title);
    expect(guide.meta_description.length).toBeLessThanOrEqual(165);
    expect(guide.body_md).toBe(parsed.body_md);
    expect(guide.faq).toBe(parsed.faq);
    expect(editorialGuideGate(topic, guide)).not.toContain("invalid_seo_metadata");
    expect(normalizeEditorialSeoMetadata(topic, guide).normalizedFields).toEqual([]);
  });
  it("does not fill empty fields or salvage incomplete provider responses", () => {
    const guide = normalizeEditorialSeoMetadata(topic, {
      ...draft,
      seo_title: "",
      meta_description: " \n ",
    }).guide;
    expect(guide.seo_title).toBe("");
    expect(guide.meta_description).toBe("");
    expect(editorialGuideGate(topic, guide)).toContain("invalid_seo_metadata");
    expect(() =>
      parseEditorialGatewayCompletion({
        choices: [{ finish_reason: "length", message: { content: JSON.stringify(draft) } }],
      }),
    ).toThrow("editorial_output_truncated");
  });
  it("retains substantive claims and markup blockers after formatting", () => {
    const unsafe = normalizeEditorialSeoMetadata(topic, {
      ...draft,
      body_md:
        body +
        "\n\nThis plan is guaranteed safe for all participants.\n\n<iframe src='https://example.invalid'></iframe>",
    }).guide;
    expect(editorialGuideGate(topic, unsafe)).toEqual(
      expect.arrayContaining(["unsupported_precise_factual_claim", "unsafe_article_markup"]),
    );
  });
  it("rejects an oversized unbroken token instead of splitting a word or surrogate pair", () => {
    const guide = normalizeEditorialSeoMetadata(
      { title: "x".repeat(100) },
      { ...draft, seo_title: "x".repeat(64) + "\uD83D\uDE00" + "suffix" },
    ).guide;
    expect(guide.seo_title).toBe("");
    expect(editorialGuideGate(topic, guide)).toContain("invalid_seo_metadata");
  });
  it("keeps a complete short prefix rather than slicing an oversized following token", () => {
    const guide = normalizeEditorialSeoMetadata(topic, {
      ...draft,
      excerpt: "Practical guide " + "x".repeat(300),
      meta_description: "Useful tips " + "x".repeat(180),
    }).guide;
    expect(guide.excerpt).toBe("Practical guide");
    expect(guide.meta_description).toBe("Useful tips");
  });
  it("preserves one paid call, draft ownership and CAS, and links actual canonical routes", () => {
    const engine = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");
    const parserIndex = engine.indexOf("parseEditorialGatewayCompletion(payload)");
    const normalizerIndex = engine.indexOf("normalizeEditorialSeoMetadata(candidate, generated)");
    const gateIndex = engine.indexOf("editorialGuideGate(candidate, generated)");
    expect(parserIndex).toBeGreaterThanOrEqual(0);
    expect(normalizerIndex).toBeGreaterThan(parserIndex);
    expect(gateIndex).toBeGreaterThan(normalizerIndex);
    expect(engine.match(/await providerFetch\(/g)).toHaveLength(1);
    expect(engine).toContain('auto: true, article_agent: "hub"');
    expect(engine).toContain('.eq("status", "draft").eq("updated_at", saved.updated_at)');
    expect(engine).toContain("seo_metadata_normalized_fields: normalizedSeo.normalizedFields");
    const blog = readFileSync("src/routes/blog.index.tsx", "utf8");
    for (const sport of ["football", "futsal"]) {
      const route = "/" + sport + "-kuala-lumpur";
      expect(blog).toContain('to="' + route + '"');
      expect(readFileSync("src/routes" + route + ".tsx", "utf8")).toContain(
        'createFileRoute("' + route + '")',
      );
    }
  });
});
