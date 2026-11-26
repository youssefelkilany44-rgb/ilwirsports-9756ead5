import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  EDITORIAL_TOPICS, pickEditorialTopic, editorialGuideGate, editorialTitleOverlap,
  guideWordCount, type GeneratedGuide,
} from "@/lib/article-editorial-autopilot-policy";

const server = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");
const parent = readFileSync("src/lib/article-autopilot.server.ts", "utf8");

function goodGuide(): GeneratedGuide {
  const sections = Array.from({ length: 9 }, (_, i) => [
    "## Practical section " + (i + 1),
    ...Array.from({ length: 5 }, (_, j) =>
      "This illustrative example " + i + "-" + j +
      " explains a specific choice for a social sports organizer and the practical trade-off in team fairness, preparation, communication and turn taking. " +
      "A checklist helps players compare the option to their own needs without assuming a real venue, price, player or event."),
  ].join("\n\n"));
  return {
    excerpt: "A grounded way to prepare for your next community sports session.",
    seo_title: "A practical sports session guide",
    meta_description: "Use practical examples and checklists to organize a fair social sports session.",
    body_md: [
      "[Find sessions](/sessions) and [Browse clubs](/clubs) for public participation.",
      "[Verified futsal hub](/futsal-kuala-lumpur) for real public futsal discovery.",
      ...sections,
    ].join("\n\n"),
    faq: Array.from({ length: 5 }, (_, i) => ({
      q: "How should a beginner handle situation " + i + "?",
      a: "Agree on a practical example with the organizer before playing. Clear expectations and reasonable turns matter more than pretending a specific session exists.",
    })),
  };
}

describe("Spec036 R186 source-grounded editorial generation gates", () => {
  it("has a finite, unique topic bank and does NOT invent nonexistent city hubs", () => {
    expect(EDITORIAL_TOPICS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(EDITORIAL_TOPICS.map(x => x.slug)).size).toBe(EDITORIAL_TOPICS.length);
    for (const topic of EDITORIAL_TOPICS) {
      expect(topic.links).toContain("https://ilwirsports.app/sessions");
      expect(topic.links).toContain("https://ilwirsports.app/clubs");
      expect(topic.links).not.toContain("https://ilwirsports.app/padel-kuala-lumpur");
      expect(topic.links).not.toContain("https://ilwirsports.app/pickleball-kuala-lumpur");
      expect(topic.links).not.toContain("https://ilwirsports.app/basketball-kuala-lumpur");
    }
  });
  it("will not regenerate an already owned or manually written article slug/title", () => {
    const first = EDITORIAL_TOPICS[0];
    const nextFocus = EDITORIAL_TOPICS.find(t => (t.sport === "futsal" || t.sport === "football") && t.slug !== first.slug);
    expect(pickEditorialTopic([{ slug: first.slug, title: first.title }])?.slug).toBe(nextFocus?.slug);
    expect(editorialTitleOverlap(first.title, first.title)).toBe(1);
    expect(editorialTitleOverlap("Generic game", first.title)).toBeLessThan(0.83);
    expect(pickEditorialTopic(EDITORIAL_TOPICS.map(x => ({ slug: x.slug, title: x.title })))).toBeNull();
  });
  it("R210 favors the finite football/futsal fallback before other sports, then rotates fairly", () => {
    const focused = EDITORIAL_TOPICS.filter(t => t.sport === "futsal" || t.sport === "football");
    const rest = EDITORIAL_TOPICS.filter(t => t.sport !== "futsal" && t.sport !== "football");
    expect(focused).toHaveLength(6);
    // No new topic generated: only six known, source-verified curated ideas.
    // Owning each earlier guide must advance to a distinct remaining guide.
    for (let i = 0; i < focused.length; i++) {
      const owned = focused.slice(0, i).map(t => ({ slug: t.slug, title: t.title }));
      expect(pickEditorialTopic(owned)?.slug).toBe(focused[i].slug);
    }
    expect(pickEditorialTopic(focused.map(t => ({slug:t.slug,title:t.title})))?.slug).toBe(rest[0].slug);
    expect(pickEditorialTopic(EDITORIAL_TOPICS.map(t => ({slug:t.slug,title:t.title})))).toBeNull();
    // Manual article with an identical title must block a nominally free slug.
    expect(pickEditorialTopic([{slug:"manual-guide",title:focused[0].title}])?.slug).toBe(focused[1].slug);
  });
  it("accepts a substantively useful source-linked long guide while rejecting thin filler", () => {
    const topic = EDITORIAL_TOPICS[0];
    const guide = goodGuide();
    expect(guideWordCount(guide.body_md)).toBeGreaterThan(1800);
    expect(editorialGuideGate(topic, guide)).toEqual([]);
    expect(editorialGuideGate(topic, { ...guide, body_md: "Generic advice, no sources, few sections." }))
      .toContain("guide_depth_outside_1100_2400");
  });
  it("blocks invented outbound links and counterfeit firsthand claims", () => {
    const topic = EDITORIAL_TOPICS[0];
    const guide = goodGuide();
    expect(editorialGuideGate(topic, { ...guide, body_md: guide.body_md + "\n\n[Fabricated ranking](https://example.invalid/top-futsal)" }))
      .toContain("unverified_link_in_body");
    expect(editorialGuideGate(topic, { ...guide, body_md: guide.body_md + "\n\nWe personally tested these courts." }))
      .toContain("unverified_firsthand_claim");
    expect(editorialGuideGate(topic, { ...guide, body_md: guide.body_md + "\n\n<iframe src=\"https://example.com\"></iframe>" }))
      .toContain("unsafe_article_markup");
    expect(editorialGuideGate(topic, { ...guide, body_md: guide.body_md + "\n\nBooking costs RM 89." }))
      .toContain("unverified_local_price_or_experience");
  });
  it("blocks unsupported medical, rules and real-dimension claims without blocking clear hypotheticals", () => {
    const topic = EDITORIAL_TOPICS[0], guide = goodGuide();
    const audit = (claim: string) => editorialGuideGate(topic, { ...guide, body_md: guide.body_md + "\n\n" + claim });
    expect(audit("A minimum of 1.5L is required for every player.")).toContain("unsupported_precise_factual_claim");
    expect(audit("An injury-free match is guaranteed when you follow these steps.")).toContain("unsupported_precise_factual_claim");
    expect(audit("FIFA futsal rules require every match to follow this format.")).toContain("unsupported_precise_factual_claim");
    expect(audit("The pitch must be 50–60m long for a real 7v7 match.")).toContain("unsupported_precise_factual_claim");
    expect(audit("Hypothetical example: a fictional pitch of 50m may be used for this illustration.")).not.toContain("unsupported_precise_factual_claim");
  });
  it("rejects intentionally repeated paragraph padding and missing conversion path", () => {
    const topic = EDITORIAL_TOPICS[0], guide = goodGuide();
    const padded = Array.from({ length: 100 }, () =>
      "This is a long generic padded paragraph about sports sessions which repeats without adding any new value for players or organizers.").join("\n\n");
    expect(editorialGuideGate(topic, { ...guide, body_md: padded })).toContain("repeated_paragraph_padding");
    expect(editorialGuideGate(topic, { ...guide, body_md: guide.body_md.replace("[Browse clubs](/clubs)", "Browse clubs") }))
      .toContain("verified_discovery_links_missing");
  });
  it("keeps spending limited, new documents agent-owned, manual documents untouched and publish CAS-guarded", () => {
    expect(server).toContain('if (value === undefined) return 5');
    expect(server).toContain('return Math.max(0, Math.min(10, Number(value)))');
    expect(server).toContain('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(server).toContain('select("slug,title")');
    expect(server).toContain("pickEditorialTopic(");
    expect(server).toContain('status: "draft"');
    expect(server).toContain('author_name: "ILWIR Editorial"');
    expect(server).toContain('auto: true, article_agent: "hub"');
    expect(server).toContain('score < 80');
    expect(server).toContain('.eq("status", "draft").eq("updated_at", saved.updated_at)');
    expect(server).toContain('.contains("metadata", { auto: true, article_agent: "hub" })');
    expect(server).toContain('status: "published"');
    expect(server).not.toContain('from("articles").upsert(');
    expect(server).not.toContain('update({ body_md:');
    expect(parent).toContain("await runEditorialPublishingTick(db, env, globalThis.fetch, searchSignals)");
    expect(parent).toContain("out.editorial =");
    expect(parent).toContain('out.hero?.budget === "completed"');
    expect(parent).toContain('out.budget = "product_generation_deferred_for_editorial"');
  });
});
