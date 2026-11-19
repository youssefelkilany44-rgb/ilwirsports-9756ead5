import { describe, expect, it } from "vitest";
import { buildSessionArticleFacts } from "@/lib/session-article/facts";
import { renderSessionArticleTemplate } from "@/lib/session-article/template";
import { numbersAreGrounded, sessionArticleIndexable, slopLint } from "@/lib/session-article/gates";

const SESSION = {
  id: "10000000-0000-4000-8000-000000000001",
  title: "Monday futsal",
  slug: "monday-futsal",
  sport: "Futsal",
  format: "5v5",
  start_at: "2026-11-02T12:00:00Z",
  end_at: "2026-11-02T22:00:00+08:00",
  is_ended: false,
  capacity: 12,
  fee_cents: 2000,
  currency: "MYR",
  visibility: "public",
  status: "scheduled",
  min_skill: "Beginner",
  gender: "Mixed",
  host_display_name: "Public Host",
  player_name: "Private Player Name",
  phone: "+60123456789",
  email: "player@example.test",
};

const VENUE = {
  name: "City Futsal Court",
  address: "12 Jalan Example",
  city: "Kuala Lumpur",
  map_url: "https://maps.example.test/city-court",
  prayer_info_verified: false,
  prayer_info: "Unverified prayer room claim",
};

const COUNTS = { booked: 5, verified_check_ins: 0, hosted_sessions: 4 };
const HISTORY = { past_session_count: 1, sports: ["Futsal"], upcoming_sessions: [] };
const REVIEWS = [
  {
    stars: 5,
    status: "visible",
    consent_public: true,
    verified_attendance: true,
    reviewer_kind: "verified",
    reviewer_name: "Private Reviewer Name",
    guest_name: "Private Guest Name",
    phone: "+60111222333",
    email: "reviewer@example.test",
    review_text: "A public review that must not enter the AI facts payload.",
  },
  { stars: 1, status: "pending", consent_public: true, review_text: "Pending" },
  { stars: 5, status: "visible", consent_public: false, review_text: "Not consented" },
];

const RECAP = null;

describe("session article facts", () => {
  it("keeps attendee identities and contact details out while retaining public aggregates", () => {
    const facts = buildSessionArticleFacts(SESSION, VENUE, COUNTS, HISTORY, REVIEWS, RECAP);
    const serialized = JSON.stringify(facts);

    expect(serialized).not.toContain("Private Player Name");
    expect(serialized).not.toContain("Private Reviewer Name");
    expect(serialized).not.toContain("Private Guest Name");
    expect(serialized).not.toContain("+60123456789");
    expect(serialized).not.toContain("+60111222333");
    expect(serialized).not.toContain("player@example.test");
    expect(serialized).not.toContain("reviewer@example.test");
    expect(serialized).not.toContain("Unverified prayer room claim");
    expect(facts.host.displayName).toBe("Public Host");
    expect(facts.reviews.visibleConsentedCount).toBe(1);
  });
});

describe("session article template", () => {
  it("renders the seven live sections and real-field FAQs, with the end section only after the session", () => {
    const facts = buildSessionArticleFacts(SESSION, VENUE, COUNTS, HISTORY, REVIEWS, RECAP);
    const template = renderSessionArticleTemplate(facts);
    expect(facts.session.startAtDisplay).toContain("8:00");

    expect(template.body_md).toContain("## What, when and where");
    expect(template.body_md).toContain("## Who is coming");
    expect(template.body_md).toContain("## The host");
    expect(template.body_md).toContain("## The venue on ILWIR");
    expect(template.body_md).toContain("## How the match is played");
    expect(template.body_md).toContain("## What to bring and how to join");
    expect(template.body_md).toContain("## Frequently asked questions");
    expect(template.body_md).not.toContain("## After the session");
    expect(template.body_md).not.toMatch(/prayer|mosque/i);
    expect(slopLint(template.body_md)).toEqual([]);
    expect(template.body_md).toContain("https://maps.example.test/city-court");
    expect(template.faq.length).toBeGreaterThanOrEqual(3);
    expect(template.faq.some((item: { answer: string }) => item.answer.includes("RM20.00"))).toBe(true);

    const endedFacts = buildSessionArticleFacts(
      { ...SESSION, is_ended: true, status: "completed" },
      VENUE,
      { ...COUNTS, verified_check_ins: 3 },
      HISTORY,
      [REVIEWS[0], { stars: 4, status: "visible", consent_public: true, verified_attendance: true, reviewer_kind: "verified" }, { stars: 5, status: "visible", consent_public: true, verified_attendance: true, reviewer_kind: "verified" }],
      { mvp_recorded: true, host_write_up: "A host recap with verified details.", photo_count: 1 },
    );
    const endedTemplate = renderSessionArticleTemplate(endedFacts);
    expect(endedTemplate.body_md).toContain("## After the session");
    expect(endedTemplate.body_md).toContain("3 QR-verified check-ins");
    expect(endedTemplate.body_md).toContain("MVP has been recorded");
  });
});
describe("session article gates", () => {
  it("rejects invented numbers and banned prose while accepting fact-backed amounts", () => {
    const facts = buildSessionArticleFacts(SESSION, VENUE, COUNTS, HISTORY, REVIEWS, RECAP);
    const template = renderSessionArticleTemplate(facts);
    expect(facts.session.startAtDisplay).toContain("8:00");

    expect(numbersAreGrounded("The fee is RM25.", facts)).toBe(false);
    expect(numbersAreGrounded("The fee is RM2000.", facts)).toBe(false);
    expect(numbersAreGrounded("The fee is RM20.00.", facts)).toBe(true);
    expect(numbersAreGrounded(template.body_md, facts)).toBe(true);
    expect(slopLint("We will delve into the tactical landscape.")).toContain("delve");
  });

  it("keeps thin, private, cancelled, QA, low-readiness, and duplicate pages out of the index", () => {
    const thin = buildSessionArticleFacts(SESSION, VENUE, COUNTS, HISTORY, REVIEWS, RECAP);
    const article = { readinessScore: 70, body_md: "A short session article with known details." };

    const thinDecision = sessionArticleIndexable(article, thin, []);
    expect(thinDecision.index).toBe(false);
    expect(thinDecision.reason).toBeTruthy();

    const readyFacts = buildSessionArticleFacts(
      { ...SESSION, is_ended: true, status: "completed" },
      VENUE,
      { ...COUNTS, verified_check_ins: 3 },
      HISTORY,
      [
        { stars: 5, status: "visible", consent_public: true, verified_attendance: true, reviewer_kind: "verified" },
        { stars: 4, status: "visible", consent_public: true, verified_attendance: true, reviewer_kind: "verified" },
        { stars: 5, status: "visible", consent_public: true, verified_attendance: true, reviewer_kind: "verified" },
      ],
      { photo_count: 0 },
    );
    const eligibleArticle = { readinessScore: 60, body_md: "A grounded report with enough distinct verified session details to publish." };
    expect(sessionArticleIndexable(eligibleArticle, readyFacts, []).index).toBe(true);
    expect(sessionArticleIndexable({ ...eligibleArticle, readinessScore: 59 }, readyFacts, []).index).toBe(false);
    const writeupFacts = buildSessionArticleFacts(
      { ...SESSION, is_ended: true, status: "completed" },
      VENUE,
      { ...COUNTS, verified_check_ins: 1 },
      HISTORY,
      [],
      { host_write_up: Array.from({ length: 150 }, () => "recorded").join(" "), photo_count: 1 },
    );
    expect(sessionArticleIndexable(eligibleArticle, writeupFacts, []).index).toBe(true);

    const venueHistoryFacts = buildSessionArticleFacts(
      SESSION,
      VENUE,
      COUNTS,
      { ...HISTORY, past_session_count: 3 },
      [],
      RECAP,
    );
    expect(sessionArticleIndexable(eligibleArticle, venueHistoryFacts, []).index).toBe(true);
    expect(
      sessionArticleIndexable(eligibleArticle, readyFacts, [{ body_md: eligibleArticle.body_md }]).reason,
    ).toBe("near_duplicate");

    const privateFacts = buildSessionArticleFacts(
      { ...SESSION, is_ended: true, status: "completed", visibility: "private" },
      VENUE,
      { ...COUNTS, verified_check_ins: 3 },
      HISTORY,
      [
        { stars: 5, status: "visible", consent_public: true },
        { stars: 4, status: "visible", consent_public: true },
        { stars: 5, status: "visible", consent_public: true },
      ],
      RECAP,
    );
    const cancelledFacts = buildSessionArticleFacts(
      { ...SESSION, is_ended: true, status: "cancelled" },
      VENUE,
      { ...COUNTS, verified_check_ins: 3 },
      HISTORY,
      [
        { stars: 5, status: "visible", consent_public: true },
        { stars: 4, status: "visible", consent_public: true },
        { stars: 5, status: "visible", consent_public: true },
      ],
      RECAP,
    );
    const qaFacts = buildSessionArticleFacts(
      { ...SESSION, is_ended: true, status: "completed", is_qa: true },
      VENUE,
      { ...COUNTS, verified_check_ins: 3 },
      HISTORY,
      [
        { stars: 5, status: "visible", consent_public: true },
        { stars: 4, status: "visible", consent_public: true },
        { stars: 5, status: "visible", consent_public: true },
      ],
      RECAP,
    );
    expect(sessionArticleIndexable(eligibleArticle, privateFacts, []).reason).toBe("private_session");
    expect(sessionArticleIndexable(eligibleArticle, cancelledFacts, []).reason).toBe("cancelled_session");
    expect(sessionArticleIndexable(eligibleArticle, qaFacts, []).reason).toBe("qa_session");
  });
});
describe("session article formation guide (FR-021 item 5)", () => {
  function render(sessionOverrides: Record<string, unknown>, lineup: unknown = null) {
    const facts = buildSessionArticleFacts(
      { ...SESSION, ...sessionOverrides },
      VENUE,
      COUNTS,
      HISTORY,
      REVIEWS,
      RECAP,
      lineup,
    );
    return { facts, body: renderSessionArticleTemplate(facts).body_md };
  }

  function formationSection(body: string): string {
    const after = body.split("## How the match is played")[1];
    return after ? after.split("\n\n## ")[0] : "";
  }

  it("renders the futsal 5v5 default shape as GK + 1-2-1 with 5 players a side", () => {
    const { body } = render({ sport: "Futsal", format: "5v5" });
    const section = formationSection(body);
    expect(section).toContain("GK + 1-2-1");
    expect(section).toContain("5 players a side");
    // Canonical formation source labels PIVO as "Striker"; do not invent "Pivot" in the article.
    expect(section).toContain("Goalkeeper, Defender, Left Wing, Right Wing, Striker");
  });

  it("renders the football 11v11 default shape as 4-3-3", () => {
    const { body } = render({ sport: "Football", format: "11v11" });
    const section = formationSection(body);
    expect(section).toContain("GK + 4-3-3");
    expect(section).toContain("11 players a side");
  });

  it("uses the saved lineup formation and team count over the sport default", () => {
    const { facts, body } = render(
      { sport: "Football", format: "11v11" },
      { formation: "4-4-2", teamCount: 3 },
    );
    const section = formationSection(body);
    expect(section).toContain("GK + 4-4-2");
    expect(section).toContain("3 teams");
    expect(section).not.toContain("4-3-3");
    expect(facts.formation?.source).toBe("saved");
  });

  it("falls back to the default formation when the saved name is not defined for the format", () => {
    const { body } = render(
      { sport: "Futsal", format: "5v5" },
      { formation: "3-3-4", teamCount: 2 },
    );
    const section = formationSection(body);
    expect(section).toContain("GK + 1-2-1");
    expect(section).not.toContain("3-3-4");
    expect(section).toContain("2 teams");
  });

  it("omits the match-play section entirely for other sports", () => {
    const { body } = render({ sport: "Badminton", format: "5v5" });
    expect(body).not.toContain("## How the match is played");
    expect(body).not.toMatch(/GK \+|players a side/);
  });

  it("keeps the rendered formation guide grounded and free of banned prose", () => {
    const futsal = render({ sport: "Futsal", format: "5v5" });
    const saved = render({ sport: "Football", format: "11v11" }, { formation: "4-4-2", teamCount: 3 });
    expect(numbersAreGrounded(futsal.body, futsal.facts)).toBe(true);
    expect(numbersAreGrounded(saved.body, saved.facts)).toBe(true);
    expect(numbersAreGrounded("Futsal: 9 players a side.", futsal.facts)).toBe(false);
    expect(slopLint(formationSection(futsal.body))).toEqual([]);
    expect(slopLint(formationSection(saved.body))).toEqual([]);
  });
});
