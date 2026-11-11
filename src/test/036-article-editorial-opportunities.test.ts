// @vitest-environment node
import { describe, expect, it } from "vitest";
import { selectEditorialTopics } from "@/lib/article-editorial-opportunities";

describe("Spec036 first-party Google research selection", () => {
  const row = (query: string, impressions: number, ctr = 0.02) => ({
    query,
    impressions,
    ctr,
    clicks: 1,
    position: 8,
  });

  it("prioritizes genuine sports-search demand and records intent, not an article to publish", () => {
    const topics = selectEditorialTopics([
      row("futsal near me", 123, 0.008),
      row("badminton court in petaling jaya", 35),
      row("court futsal near me", 86),
      row("arbitrary unrelated query", 3000),
    ]);
    expect(topics.map((topic) => topic.query)).toEqual([
      "futsal near me",
      "court futsal near me",
      "badminton court in petaling jaya",
    ]);
    expect(topics.map((topic) => topic.intent)).toEqual(["join", "venue", "venue"]);
    expect(topics.every((topic) => topic.nextAction === "improve_existing_page_or_research")).toBe(
      true,
    );
  });

  it("rejects private identifiers, links, noisy rows and impressionless guesses", () => {
    const topics = selectEditorialTopics([
      row("futsal player you@example.com", 500),
      row("futsal https://x.example", 500),
      row("futsal telephone +60123456789", 500),
      row("futsal court", 1),
      { query: "badminton near me", clicks: 1, impressions: 120, ctr: Number.NaN, position: 3 },
      row("badminton near me", 56),
    ]);
    expect(topics.map((topic) => topic.query)).toEqual(["badminton near me"]);
  });

  it("deduplicates normalized terms, honors a cap and handles no data without fabricated zeros", () => {
    const topics = selectEditorialTopics(
      [
        row("FUTSAL  NEAR ME", 100),
        row("futsal near me", 50),
        row("badminton near me", 60),
        row("football sessions", 70),
      ],
      2,
    );
    expect(topics).toHaveLength(2);
    expect(topics.map((topic) => topic.sport)).toEqual(["futsal", "football"]);
    expect(selectEditorialTopics([], 3)).toEqual([]);
    expect(selectEditorialTopics([row("futsal near me", 100)], 0)).toEqual([]);
  });
});
