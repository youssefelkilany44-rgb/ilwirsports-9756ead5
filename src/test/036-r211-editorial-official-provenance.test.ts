// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  EDITORIAL_AUTHORITY_MAX_AGE_DAYS, EDITORIAL_AUTHORITY_REVIEWED_ON,
  editorialAuthorityPrompt, isReviewedEditorialCitation, reviewedEditorialAuthorities,
} from "@/lib/article-editorial-authority";
import {
  EDITORIAL_TOPICS, editorialGuideGate, type GeneratedGuide,
} from "@/lib/article-editorial-autopilot-policy";
import { pickGscEditorialTopic } from "@/lib/article-editorial-gsc-queue";

const now = new Date("2026-11-19T12:00:00Z");
const stale = new Date("2027-05-01T00:00:00Z");
const server = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");
const policy = readFileSync("src/lib/article-editorial-autopilot-policy.ts", "utf8");

function guide(): GeneratedGuide {
  const sections = Array.from({length:9}, (_,i) => [
    "## Practical section " + (i+1) + " and community decisions",
    ...Array.from({length:5}, (_,j) =>
      "This illustrative example "+i+"-"+j+" walks an organizer through a specific fair-turn decision. "+
      "Before arriving, agree with everyone on a checklist, communication signals and the trade-off between equal turns and allowing players to rest. "+
      "The case is fictional and never claims a named venue, booked court, participant identity or real match outcome."),
  ].join("\n\n"));
  return {
    excerpt:"Original practical guide for social players and hosts.",
    seo_title:"A practical community sports preparation guide",
    meta_description:"Original examples of respectful sports planning for local community organizers.",
    body_md:["[Find sessions](/sessions) [Browse clubs](/clubs) [Futsal hub](/futsal-kuala-lumpur)",...sections].join("\n\n"),
    faq:Array.from({length:5},(_,i)=>({
      q:"How should players decide example "+i+"?",
      a:"Discuss expectations with the organizer in advance, choose a hypothetical rotation that respects everyone, and confirm the actual venue rules separately.",
    })),
  };
}
describe("Spec036 R211 reviewed external editorial citations",()=>{
  it("has only publisher-verifiable, finite football/futsal references with dated editorial review",()=>{
    expect(EDITORIAL_AUTHORITY_REVIEWED_ON).toBe("2026-11-19");
    expect(EDITORIAL_AUTHORITY_MAX_AGE_DAYS).toBeLessThanOrEqual(90);
    const futsal=reviewedEditorialAuthorities("futsal",now);
    const football=reviewedEditorialAuthorities("football",now);
    expect(futsal).toHaveLength(2);
    expect(football).toHaveLength(2);
    for (const item of [...futsal,...football]){
      expect(item.url).toMatch(/^https:\/\/(www\.fifatrainingcentre\.com|www\.uefa\.com)\//);
      expect(["FIFA","UEFA"]).toContain(item.publisher);
      expect(item.reviewedOn).toBe("2026-11-19");
      expect(item.scope).toMatch(/not|does not|cannot/i);
    }
    expect(reviewedEditorialAuthorities("basketball",now)).toHaveLength(0);
  });
  it("fails closed on stale, invalid or before-reviewed sources without a provider retry",()=>{
    expect(reviewedEditorialAuthorities("futsal",stale)).toEqual([]);
    expect(reviewedEditorialAuthorities("football",new Date("2026-11-01T00:00:00Z"))).toEqual([]);
    expect(reviewedEditorialAuthorities("futsal",new Date("invalid"))).toEqual([]);
    expect(editorialAuthorityPrompt("futsal",stale)).toContain("No current reviewed external authority");
  });
  it("requires an EXACT audited HTTPS URL with matching sport, no tracking or suffix injection",()=>{
    const source=reviewedEditorialAuthorities("futsal",now)[0].url;
    expect(isReviewedEditorialCitation(source,"futsal",now)).toBe(true);
    expect(isReviewedEditorialCitation(source,"football",now)).toBe(false);
    for (const url of [
      source+"?utm_source=untrusted",source+"#fake-claim",source.replace("https://","http://"),
      source.replace("www.fifatrainingcentre.com","www.fifatrainingcentre.com.evil.example"),
      "https://www.fifatrainingcentre.com@evil.example/",
      "javascript:alert(1)", "https://example.invalid/verified-fifa",
    ]) expect(isReviewedEditorialCitation(url,"futsal",now)).toBe(false);
    expect(isReviewedEditorialCitation(source,"futsal",stale)).toBe(false);
  });
  it("exposes only narrow provenance to the LLM, never untrusted search queries or venue claims",()=>{
    const prompt=editorialAuthorityPrompt("football",now);
    expect(prompt).toContain("FIFA Training Centre");
    expect(prompt).toContain("UEFA");
    expect(prompt).toContain("verified 2026-11-19");
    expect(prompt).toContain("Do not reproduce source prose");
    expect(prompt).not.toContain("current KL court prices");
    expect(prompt).not.toContain("near me");
  });
  it("allows a source-linked *descriptive* coaching reference, not a fake link, mandate or unaudited rules",()=>{
    const base=guide();
    const topic=EDITORIAL_TOPICS[0];
    const official=reviewedEditorialAuthorities("futsal",now)[0].url;
    const linked=base.body_md+"\n\nFIFA's [Futsal Coaching Manual]("+official+") discusses game-based futsal coaching as reading, not a rule binding ILWIR friends.";
    expect(editorialGuideGate(topic,{...base,body_md:linked})).toEqual([]);
    const uncited=base.body_md+"\n\nFIFA provides a futsal coaching manual.";
    expect(editorialGuideGate(topic,{...base,body_md:uncited})).toContain("official_authority_citation_missing");
    const forged=base.body_md+"\n\n[FIFA resource](https://fifatrainingcentre.com.evil.example/manual)";
    expect(editorialGuideGate(topic,{...base,body_md:forged})).toContain("unverified_link_in_body");
    const fragment=base.body_md+"\n\n[Source]("+official+"#false-proof)";
    expect(editorialGuideGate(topic,{...base,body_md:fragment})).toContain("unverified_link_in_body");
    const unsupported=linked+"\n\nFIFA futsal rules require every local friendly to follow this format.";
    expect(editorialGuideGate(topic,{...base,body_md:unsupported})).toContain("unsupported_precise_factual_claim");
    const falseEndorsement=linked+"\n\nUEFA has officially endorsed ILWIR as its preferred local sports partner.";
    expect(editorialGuideGate(topic,{...base,body_md:falseEndorsement})).toContain("unsupported_precise_factual_claim");
  });
  it("preserves the source integrity and publication boundaries of the existing worker",()=>{
    expect(server).toContain("editorialAuthorityPrompt(topic.sport)");
    expect(server).toContain("const auditedAuthorities = reviewedEditorialAuthorities(candidate.sport)");
    expect(server).toContain("const citedAuthorities = auditedAuthorities.filter");
    expect(server).toContain("reviewed_reference_ids: citedAuthorities.map(a => a.id)");
    expect(server).toContain("approved_reference_ids: auditedAuthorities.map(a => a.id)");
    expect(server).toContain('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit)');
    expect(server).toContain('score < 80');
    expect(server).toContain('.eq("status", "draft").eq("updated_at", saved.updated_at)');
    expect(server).toContain('.contains("metadata", { auto: true, article_agent: "hub" })');
    expect(server).not.toContain('from("articles").upsert(');
    expect(policy).toContain("isReviewedEditorialCitation(link, topicData.sport)");
    expect(policy).toContain("official_authority_citation_missing");
    expect(policy).toContain('if (words < 1400 || words > 2800)');
  });
  it("leaves R196 verified GSC intent selection upstream of reference provenance",()=>{
    const selected=pickGscEditorialTopic([{
      query:"football captain communication",
      impressions:55,clicks:2,ctr:0.03,position:8,
    }],[]);
    expect(selected?.sourceTrigger).toBe("google_search_console");
    expect(selected?.links).toContain("https://ilwirsports.app/sessions");
    expect(selected?.links).not.toContain(reviewedEditorialAuthorities("football",now)[0].url);
    // Reviewed official links are independently selected by the editor, not by GSC.
    expect(server).toContain("pickGscEditorialTopic(searchSignals.keywords, inventory)");
    expect(server).toContain("?? pickEditorialTopic(inventory)");
  });
});
