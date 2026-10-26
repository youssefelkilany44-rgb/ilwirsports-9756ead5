import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;

const db = vi.hoisted(() => {
  const state = {
    articles: [] as Row[],
    calls: [] as Array<[string, string, ...unknown[]]>,
  };

  function from(table: string) {
    let rows: Row[] = table === "articles" ? state.articles.slice() : [];
    const builder: any = {
      select() {
        return builder;
      },
      eq(column: string, value: unknown) {
        state.calls.push([table, "eq", column, value]);
        rows = rows.filter((row) => row[column] === value);
        return builder;
      },
      not(column: string, operator: string, value: unknown) {
        state.calls.push([table, "not", column, operator, value]);
        if (operator === "is" && value === null) {
          rows = rows.filter((row) => row[column] !== null && row[column] !== undefined);
        }
        return builder;
      },
      or(expression: string) {
        state.calls.push([table, "or", expression]);
        if (table === "articles") {
          rows = rows.filter((row) => {
            const metadata = row.metadata as Row | null | undefined;
            return (
              metadata?.session_article == null ||
              metadata.session_article === false ||
              metadata.indexable === true
            );
          });
        }
        return builder;
      },
      gt(column: string, value: string) {
        state.calls.push([table, "gt", column, value]);
        rows = rows.filter((row) => String(row[column] ?? "") > value);
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return builder;
  }

  return { state, client: { from: vi.fn(from) } };
});

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: (path: string) => (options: unknown) => ({ path, options }),
}));
vi.mock("@/lib/store-public-client.server", () => ({
  getPublicStoreClient: () => db.client,
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: db.client }));
vi.mock("@/lib/error-reporter.server", () => ({
  reportServerError: vi.fn(),
  toReport: vi.fn(() => ({})),
}));
vi.mock("@/lib/sports-hub.functions", () => ({ listSportHubCoverage: vi.fn(async () => []) }));
vi.mock("@/lib/seo-taxonomy", () => ({ getSport: vi.fn(() => null) }));
vi.mock("@/lib/store-public-catalogue.server", () => ({
  isPublicCatalogueEligible: vi.fn(() => true),
}));

import { Route as LlmsRoute } from "@/routes/llms[.]txt";

const FILTER =
  "metadata->>session_article.is.null,metadata->>session_article.eq.false,metadata->>indexable.eq.true";

beforeEach(() => {
  db.state.articles = [
    {
      slug: "thin-session-story",
      title: "Thin Session Story",
      excerpt: "Thin session content",
      meta_description: null,
      status: "published",
      published_at: "2026-10-26T00:00:00.000Z",
      metadata: { session_article: true, indexable: false, index_reason: "thin" },
    },
    {
      slug: "indexable-session-story",
      title: "Indexable Session Story",
      excerpt: "Unique session content",
      meta_description: null,
      status: "published",
      published_at: "2026-10-26T00:00:00.000Z",
      metadata: { session_article: true, indexable: true, index_reason: "real_content" },
    },
  ];
  db.state.calls.length = 0;
});

describe("023 FR-022 /llms.txt session article visibility", () => {
  it("applies the non-indexable filter and omits a thin session article", async () => {
    const route = LlmsRoute as unknown as {
      options: { server: { handlers: { GET: () => Promise<Response> } } };
    };
    const response = await route.options.server.handlers.GET();
    const body = await response.text();

    expect(db.state.calls).toContainEqual(["articles", "or", FILTER]);
    expect(body).toContain("/blog/indexable-session-story");
    expect(body).not.toContain("/blog/thin-session-story");
  });
});
