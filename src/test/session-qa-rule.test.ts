import { describe, expect, it } from "vitest";
import { PostgrestClient } from "@supabase/postgrest-js";
import { isQaSessionRow, isQaSessionTitle, SESSION_QA_POSTGRES_PATTERN } from "@/lib/session-qa";

const POSTGRES_IMATCH_AS_JS = new RegExp(SESSION_QA_POSTGRES_PATTERN);

describe("shared session QA rule", () => {
  it.each(["[QA] x", "qa-test", "probe run", "klklkk", "kll", "run probe"])(
    "classifies %s as QA",
    (title) => expect(isQaSessionRow({ title })).toBe(true),
  );

  it.each(["Qatar futsal night", "Fastest keeper challenge", "Latest match"])(
    "does not classify %s as QA",
    (title) => expect(isQaSessionRow({ title })).toBe(false),
  );

  // This translation is a JS-only smoke check, not evidence of PostgreSQL parity.
  it("matches the JS translation for ASCII anchored and boundary cases", () => {
    for (const title of [
      "[QA] bracket",
      "  [QA] leading whitespace",
      "Evening [qa] football",
      "qa-test",
      "Qa-test",
      "probe",
      "run probe",
      "run probe now",
      "klklkk",
      "  klklkk  ",
      "kll",
      "  klll ",
      "Qatar futsal night",
      "Fastest keeper challenge",
      "Contest night",
      "klklkk trailing",
      "kllx",
    ]) {
      expect(POSTGRES_IMATCH_AS_JS.test(title)).toBe(isQaSessionTitle(title));
    }
  });

  it("serializes .not(..., 'match', pattern) as the negated PostgREST regex filter", async () => {
    let requestUrl = "";
    const client = new PostgrestClient("https://example.test", {
      headers: { apikey: "test-key" },
      fetch: async (input) => {
        requestUrl = String(input);
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    await client
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .not("title", "match", SESSION_QA_POSTGRES_PATTERN);

    const url = new URL(requestUrl);
    expect(url.searchParams.get("title")).toBe(`not.match.${SESSION_QA_POSTGRES_PATTERN}`);
    expect(url.searchParams.get("select")).toBe("id");
  });

  it.each([
    { title: "normal", is_qa: true },
    { title: "normal", qa: true },
  ])("honors explicit QA flags: %o", (row) => expect(isQaSessionRow(row)).toBe(true));
});

// The QA rule is shared with the admin cleanup tool, which soft-archives
// products / articles / clubs / leagues / tournaments. A substring match there
// would archive real catalogue rows whose title merely mentions "[qa]".
describe("QA marker is a leading token, never a substring", () => {
  it.each([
    "Evening football [qa]",
    "Evening [QA] football",
    "Spring [qa] cleanup",
    "Night [qa] session",
  ])("does not classify a mid-string marker as QA: %s", (title) => {
    expect(isQaSessionRow({ title })).toBe(false);
    expect(isQaSessionTitle(title)).toBe(false);
  });

  it.each(["[qa] Evening football", "[QA] Evening football", "  [QA] Evening football", "\u00a0[qa] Night"])(
    "classifies a leading marker as QA: %s",
    (title) => {
      expect(isQaSessionRow({ title })).toBe(true);
      expect(isQaSessionTitle(title)).toBe(true);
    },
  );
});
