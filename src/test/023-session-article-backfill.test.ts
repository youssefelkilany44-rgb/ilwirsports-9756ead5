import { describe, expect, it } from "vitest";

import { processPendingSessionArticles } from "@/lib/session-article/automation.server";

const WITHOUT_ARTICLE_ID = "10000000-0000-4000-8000-000000000011";
const WITH_ARTICLE_ID = "10000000-0000-4000-8000-000000000012";

const BASE_SESSION = {
  title: "Monday futsal",
  slug: "monday-futsal",
  sport_name: "Futsal",
  play_format: "5v5",
  start_at: "2099-11-02T12:00:00Z",
  end_at: "2099-11-02T14:00:00Z",
  status: "scheduled",
  visibility: "public",
  venue_name: "City Futsal Court",
  venue_address: "12 Jalan Example",
  city: "Kuala Lumpur",
  capacity: 12,
  fee_cents: 2000,
  currency: "MYR",
};

type Call = { table: string; method: string; args: unknown[] };

/**
 * Fake PostgREST-like client. The sessions chain records every filter call and
 * returns the given rows (embedded `articles` included) for the upcoming scan only,
 * so the backfill cannot be satisfied by the second, past-session scan.
 * Article writes are recorded so the test can observe what creation wrote.
 */
function fakeBackfillDb(sessionRows: Array<Record<string, unknown>>) {
  const calls: Call[] = [];
  const writes: Array<{ table: string; value: any }> = [];
  const client = {
    from(table: string) {
      const received: string[] = [];
      let operation = "select";
      const record =
        (method: string) =>
        (...args: unknown[]) => {
          received.push(method);
          calls.push({ table, method, args });
          return query;
        };
      const query: any = {
        select: record("select"),
        eq: record("eq"),
        is: record("is"),
        not: record("not"),
        gte: record("gte"),
        lt: record("lt"),
        order: record("order"),
        limit: record("limit"),
        range: record("range"),
        insert: (input: unknown) => {
          operation = "insert";
          calls.push({ table, method: "insert", args: [input] });
          writes.push({ table, value: input });
          return query;
        },
        then: (resolve: (result: any) => unknown, reject?: (error: unknown) => unknown) => {
          let result: { data: unknown; error: unknown };
          if (operation === "insert") {
            result = { data: null, error: null };
          } else if (table === "articles") {
            // No existing session articles to refresh in the batch query.
            result = { data: [], error: null };
          } else if (table === "sessions" && received.includes("gte")) {
            result = { data: sessionRows, error: null };
          } else {
            result = { data: [], error: null };
          }
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { client, calls, writes };
}

describe("023 session article backfill", () => {
  it("anti-joins sessions on articles and never re-creates a session that already has an article", async () => {
    const { client, calls, writes } = fakeBackfillDb([
      { ...BASE_SESSION, id: WITHOUT_ARTICLE_ID, slug: "without-article", articles: [] },
      { ...BASE_SESSION, id: WITH_ARTICLE_ID, slug: "with-article", articles: [{ id: "a1" }] },
    ]);

    const result = await processPendingSessionArticles(client as any, { maxItems: 5 });

    const sessionFilters = calls.filter(
      (call) => call.table === "sessions" && call.method === "is",
    );
    // The anti-join must be on the embedded relation, not the embedded column.
    expect(sessionFilters).toContainEqual({
      table: "sessions",
      method: "is",
      args: ["articles", null],
    });
    expect(sessionFilters.some((call) => call.args[0] === "articles.id")).toBe(false);

    // Only the session without an article is passed on to article creation.
    const articleInserts = writes.filter((write) => write.table === "articles");
    expect(articleInserts).toHaveLength(1);
    expect(articleInserts[0].value.session_id).toBe(WITHOUT_ARTICLE_ID);
    expect(result.created).toBe(1);

    // Already-articled session is never re-created even though the DB returned it.
    expect(articleInserts.some((write) => write.value.session_id === WITH_ARTICLE_ID)).toBe(false);
  });
});
