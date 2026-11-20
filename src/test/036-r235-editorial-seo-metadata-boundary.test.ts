// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  EDITORIAL_TOPICS, editorialGuideGate, normalizeEditorialSeoMetadata,
  type GeneratedGuide,
} from "@/lib/article-editorial-autopilot-policy";

const topic = EDITORIAL_TOPICS.find(item => item.slug === "football-mixed-ability-position-sharing")!;
const paragraph = (index: number) => (
  `Here is an explicitly hypothetical example for stage ${index}. Organizers can ask each player about positions they enjoy, explain how rest periods will work, then revisit the choice together. ` +
  `In a practice scenario for stage ${index}, a volunteer host describes how the next rotation changes the team's shape. ` +
  "The checklist starts with player consent, balanced participation, and practical communication rather than promises about a real match. " +
  "A useful decision is to ask whether anyone would prefer a different responsibility, and to record the example for a future conversation. " +
  "No real venue, booking, attendance or player outcome is asserted. " +
  "This worked illustration compares a trade-off between a stable formation and sharing an unfamiliar position fairly. " +
  "If the example does not fit the group, the host can adapt it with the players."
);
const body = Array.from({ length: 8 }, (_, index) => (
  `## Stage ${index + 1}: Rotation decision checklist\n\n${paragraph(index + 1)}`
)).join("\n\n") +
  "\n\nRead [Find sessions](/sessions), [Browse clubs](/clubs), and [Football in KL](/football-kuala-lumpur) for verified discovery.";
const longDescription = "Practical illustrations and choices for creating fair rotation plans when players bring different experience, roles and preferences to a friendly football session in Malaysia. Read an adaptable worksheet.";
const draft: GeneratedGuide = {
  excerpt: "A practical description of a hypothetical position-sharing workflow for organizers. ".repeat(5),
  seo_title: "How to Rotate All Football Positions Responsibly in a Mixed-Ability Social Team Session Without Making Players Uncomfortable",
  meta_description: longDescription,
  body_md: body,
  faq: [1,2,3,4].map(i => ({
    q: `How can the group negotiate rotation option ${i}?`,
    a: `For option ${i}, use a hypothetical plan, invite each participant to volunteer, explain alternatives and accept feedback before settling the next example rotation.`,
  })),
};

describe("Spec036 R235 — AI-owned SEO metadata formatting without quality bypass", () => {
  it("normalizes long SEO snippets before strict gating and leaves all authored content unchanged", () => {
    expect(editorialGuideGate(topic, draft)).toContain("invalid_seo_metadata");
    const {guide, normalizedFields} = normalizeEditorialSeoMetadata(topic, draft);
    expect(normalizedFields).toEqual(["excerpt","seo_title","meta_description"]);
    expect(guide.excerpt.length).toBeLessThanOrEqual(280);
    expect(guide.seo_title).toBe(topic.title);
    expect(guide.seo_title.length).toBeLessThanOrEqual(65);
    expect(guide.meta_description.length).toBeLessThanOrEqual(165);
    expect(guide.meta_description).not.toMatch(/[\s,;:\u2013-]$/);
    expect(guide.body_md).toBe(draft.body_md);
    expect(guide.faq).toBe(draft.faq);
    expect(editorialGuideGate(topic, guide)).not.toContain("invalid_seo_metadata");
  });

  it("never fabricates missing SEO fields to pass a safety gate", () => {
    const raw={...draft,meta_description:" \n  ",seo_title:""};
    const result=normalizeEditorialSeoMetadata(topic,raw).guide;
    expect(result.meta_description).toBe("");
    expect(result.seo_title).toBe("");
    expect(editorialGuideGate(topic,result)).toContain("invalid_seo_metadata");
  });

  it("retains a safety block on false factual claims despite valid SEO fields", () => {
    const unsafe={...draft,body_md:draft.body_md+"\n\nThis hypothetical plan is guaranteed safe for all participants."};
    const fixed=normalizeEditorialSeoMetadata(topic,unsafe).guide;
    expect(editorialGuideGate(topic,fixed)).toContain("unsupported_precise_factual_claim");
  });

  it("leaves already valid SEO fields intact, including human-readable punctuation", () => {
    const valid={...draft,excerpt:"Practical advice.",seo_title:topic.title,meta_description:"Simple guide to player roles."};
    const {guide,normalizedFields}=normalizeEditorialSeoMetadata(topic,valid);
    expect(normalizedFields).toEqual([]);
    expect(guide.excerpt).toBe(valid.excerpt);
    expect(guide.meta_description).toBe(valid.meta_description);
  });

  it("keeps the single paid gateway call and every existing manual / CAS / readiness gate", () => {
    const worker=readFileSync("src/lib/article-editorial-autopilot.server.ts","utf8");
    expect(worker).toContain("parseEditorialGatewayCompletion(payload)");
    expect(worker).toContain("normalizeEditorialSeoMetadata(candidate, generated)");
    expect(worker.indexOf("normalizeEditorialSeoMetadata(candidate, generated)"))
      .toBeLessThan(worker.indexOf("editorialGuideGate(candidate, generated)"));
    expect(worker).toContain('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(worker.match(/await providerFetch\(/g)).toHaveLength(1);
    expect(worker).toContain('manual_lock: false');
    expect(worker).toContain('score < 80');
    expect(worker).toContain('.eq("status", "draft").eq("updated_at", saved.updated_at)');
    expect(worker).toContain("seo_metadata_normalized_fields: normalizedSeo.normalizedFields");
    expect(worker).not.toContain('from("articles").upsert(');
  });
});
