const compactSource = (text: string) =>
  text.replace(/\s+/g, "").replaceAll(",)", ")").replaceAll(",]", "]").replaceAll(",}", "}");
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  summarizeEditorialSessionSnapshot,
  editorialSnapshotMarkdown,
} from "@/lib/article-editorial-snapshot";

const reader = readFileSync("src/lib/article-editorial-snapshot.server.ts", "utf8");
const worker = readFileSync("src/lib/article-editorial-autopilot.server.ts", "utf8");
const policy = readFileSync("src/lib/article-editorial-autopilot-policy.ts", "utf8");
const date = "2026-11-19T11:30:00.000Z";

describe("Spec036 R217 verifiable information gain and bounded provider output", () => {
  it("provides a truthfully timestamped, real database count-by-city table", () => {
    const snapshot = summarizeEditorialSessionSnapshot("futsal", date, [
      "Wangsa Maju",
      "Wangsa Maju",
      "Petaling Jaya",
      null,
    ]);
    expect(snapshot.publicUpcoming).toBe(4);
    expect(snapshot.cities).toEqual([
      { city: "Wangsa Maju", count: 2 },
      { city: "Petaling Jaya", count: 1 },
      { city: "Unspecified city", count: 1 },
    ]);
    const markdown = editorialSnapshotMarkdown(snapshot);
    expect(compactSource(markdown)).toContain(compactSource("19 November 2026"));
    expect(compactSource(markdown)).toContain(compactSource("7:30 pm")); // UTC 11:30 -> MYT 19:30
    expect(compactSource(markdown)).toContain(compactSource("| Wangsa Maju | 2 |"));
    expect(compactSource(markdown)).toContain(compactSource("| Petaling Jaya | 1 |"));
    expect(compactSource(markdown)).toContain(compactSource("| --- | ---: |\n| Wangsa Maju | 2 |"));
    expect(compactSource(markdown)).toContain(
      compactSource("[browse current sessions](/sessions)"),
    );
    expect(compactSource(markdown)).toContain(compactSource("not a promise of availability"));
    expect(markdown).not.toContain("live availability guaranteed");
  });
  it("says zero when there really are no upcoming publicly scheduled sessions", () => {
    const snapshot = summarizeEditorialSessionSnapshot("padel", date, []);
    expect(snapshot.publicUpcoming).toBe(0);
    expect(editorialSnapshotMarkdown(snapshot)).toContain(
      "| No public upcoming sessions listed in this snapshot | 0 |",
    );
  });
  it("never permits untrusted city text to create markdown or HTML injection", () => {
    const snapshot = summarizeEditorialSessionSnapshot("football", date, [
      "Kuala Lumpur | [steal](https://evil.invalid)",
      "<script>alert(1)</script>",
    ]);
    const markdown = editorialSnapshotMarkdown(snapshot);
    expect(markdown).not.toContain("<script>");
    expect(markdown).not.toContain("| [steal]");
    expect(markdown).not.toContain("https://evil.invalid");
    expect(() => editorialSnapshotMarkdown({ ...snapshot, observedAt: "not-a-date" })).toThrow(
      "Editorial evidence timestamp invalid",
    );
  });
  it("uses exact public/future database records, never private or partial counts", () => {
    for (const token of [
      '.from("sports")',
      '.from("sessions")',
      '.eq("sport_id", sportRow.id)',
      '.eq("visibility", "public")',
      '.eq("status", "scheduled")',
      '.gt("start_at", now.toISOString())',
      '{ count: "exact" }',
      "count !== data.length",
      ".limit(500)",
      "return null",
    ])
      expect(reader).toContain(token);
  });
  it("reads verified information before paid claim and attaches it to both draft and CMS score", () => {
    const evidence = compactSource(worker).indexOf(
      compactSource("readEditorialPublicSessionEvidence(db, candidate.sport)"),
    );
    const claim = compactSource(worker).indexOf(
      compactSource('claimDailyArticleSlot(db, "hub", malaysiaDate(), dailyLimit'),
    );
    expect(evidence).toBeGreaterThan(0);
    expect(claim).toBeGreaterThan(evidence);
    expect(compactSource(worker)).toContain(compactSource('empty("source_unavailable")'));
    expect(compactSource(worker)).toContain(
      compactSource('information_gain: "verified_public_session_count_by_city"'),
    );
    expect(compactSource(worker)).toContain(compactSource("public_sessions_snapshot: {"));
    expect(compactSource(worker)).toContain(
      compactSource("cities: evidence.cities.map(({ city, count }) => ({ city, count }))"),
    );
    expect(compactSource(worker)).toContain(compactSource("editorialSnapshotMarkdown(evidence)"));
    expect((worker.match(/body_md: enrichedBody/g) ?? []).length).toBe(2);
    expect(compactSource(worker)).toContain(compactSource("score < 80"));
    expect(compactSource(worker)).toContain(compactSource('status: "draft"'));
    expect(compactSource(worker)).toContain(compactSource('status: "published"'));
    expect(worker).not.toContain('from("articles").upsert(');
  });
  it("shortens the AI generation demand without raising spend, weakening sources, or bypassing truncated output checks", () => {
    expect(compactSource(worker)).toContain(compactSource("Write roughly 1200–1450"));
    expect(compactSource(worker)).toContain(compactSource("max_tokens: 8000"));
    expect(compactSource(worker)).toContain(compactSource("AbortSignal.timeout(65_000)"));
    expect(compactSource(worker)).toContain(
      compactSource("editorialDailyLimit(env.ILWIR_AGENT_EDITORIAL_DAILY_LIMIT)"),
    );
    expect(compactSource(worker)).toContain(compactSource("if (value === undefined) return 5"));
    expect(compactSource(worker)).toContain(
      compactSource("parseEditorialGatewayCompletion(payload)"),
    );
    expect(compactSource(policy)).toContain(compactSource("guide_depth_outside_1100_2400"));
    for (const check of [
      "too_few_useful_sections",
      "faq_not_useful",
      "unverified_link_in_body",
      "unsupported_precise_factual_claim",
      "no_actionable_original_examples",
      "repeated_paragraph_padding",
    ]) {
      expect(policy).toContain(check);
    }
  });
});
