import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({
  authResponse: null as Response | null,
  requireCronAuth: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/lib/cron-auth.server", () => ({
  requireCronAuth: state.requireCronAuth,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: vi.fn() },
}));

import {
  createSessionArticle,
  createSessionArticleBestEffort,
  processPendingSessionArticles,
  replaceSessionArticleFactBlocks,
} from "@/lib/session-article/automation.server";
import { Route } from "@/routes/api/public/hooks/session-articles";

const SESSION = {
  id: "10000000-0000-4000-8000-000000000001",
  title: "Monday futsal",
  slug: "monday-futsal",
  sport_name: "Futsal",
  play_format: "5v5",
  start_at: "2026-11-02T12:00:00Z",
  end_at: "2026-11-02T14:00:00Z",
  status: "scheduled",
  visibility: "public",
  venue_name: "City Futsal Court",
  venue_address: "12 Jalan Example",
  city: "Kuala Lumpur",
  capacity: 12,
  fee_cents: 2000,
  currency: "MYR",
};

function fakeClient(
  options: {
    pending?: Array<Record<string, unknown>>;
    session?: Record<string, unknown> | null;
    failInsert?: boolean;
    lineup?: Record<string, unknown> | null;
  } = {},
) {
  const writes: Array<{ table: string; op: string; value: any }> = [];
  const updates: Array<{ table: string; value: any }> = [];
  const client = {
    from(table: string) {
      let operation = "select";
      let value: any;
      let rowLimit: number | null = null;
      const query: any = {
        select: () => query,
        eq: () => query,
        is: () => query,
        not: () => query,
        gte: () => query,
        lt: () => query,
        order: () => query,
        limit: (limit: number) => {
          rowLimit = limit;
          return query;
        },
        range: () => query,
        insert: (input: any) => {
          operation = "insert";
          value = input;
          writes.push({ table, op: operation, value });
          return query;
        },
        upsert: (input: any) => {
          operation = "upsert";
          value = input;
          writes.push({ table, op: operation, value });
          return query;
        },
        update: (input: any) => {
          operation = "update";
          value = input;
          updates.push({ table, value });
          return query;
        },
        maybeSingle: async () => ({
          data:
            table === "sessions"
              ? (options.session ?? null)
              : table === "session_lineup_settings"
                ? (options.lineup ?? null)
                : null,
          error: null,
        }),
        single: async () => ({ data: { id: "article-1" }, error: null }),
        then: (resolve: (result: any) => unknown, reject?: (error: unknown) => unknown) => {
          const result =
            operation === "insert" && options.failInsert
              ? { data: null, error: { message: "article write failed" } }
              : operation === "update"
                ? { data: null, error: null }
                : table === "articles"
                  ? {
                      data:
                        rowLimit === null
                          ? (options.pending ?? [])
                          : (options.pending ?? []).slice(0, rowLimit),
                      error: null,
                    }
                  : { data: null, error: null };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
  };
  return { client, writes, updates };
}

describe("session article automation", () => {
  beforeEach(() => {
    state.authResponse = null;
    state.requireCronAuth.mockReset().mockImplementation(async () => state.authResponse);
  });

  afterEach(() => {
    delete process.env.LOVABLE_API_KEY;
  });

  it("hooks article creation after the committed session row and before createSessionCore returns", () => {
    const source = readFileSync("src/lib/sessions.functions.ts", "utf8");
    const committedRow = source.indexOf("if (!row?.id)");
    const articleStep = source.indexOf("createSessionArticleBestEffort");
    const functionReturn = source.indexOf("return row", articleStep);
    expect(committedRow).toBeGreaterThanOrEqual(0);
    expect(articleStep).toBeGreaterThan(committedRow);
    expect(functionReturn).toBeGreaterThan(articleStep);
  });

  it("creates one linked, published deterministic article for a public session", async () => {
    const { client, writes } = fakeClient();
    const result = await createSessionArticle(client as any, SESSION);

    expect(result.created).toBe(true);
    expect(writes.filter((write) => write.table === "articles")).toHaveLength(1);
    expect(writes[0].value).toMatchObject({
      session_id: SESSION.id,
      status: "published",
      metadata: { session_article: true, ai_status: "pending", auto: true },
    });
    expect(writes[0].value.body_md).toContain("## What, when and where");
  });

  it("keeps private sessions as drafts and skips QA sessions", async () => {
    const privateDb = fakeClient();
    await createSessionArticle(privateDb.client as any, { ...SESSION, visibility: "private" });
    expect(privateDb.writes[0].value.status).toBe("draft");

    const qaDb = fakeClient();
    const qaResult = await createSessionArticle(qaDb.client as any, {
      ...SESSION,
      title: "[QA] Probe match",
    });
    expect(qaResult.created).toBe(false);
    expect(qaDb.writes).toHaveLength(0);
  });

  it("refreshes marked fact blocks without replacing staff prose", () => {
    const existing = [
      "Staff introduction.",
      "## What, when and where",
      "Staff transition text.",
      "<!-- session-facts:start -->\nOld venue fact.\n<!-- session-facts:end -->",
    ].join("\n\n");
    const template = [
      "## What, when and where",
      "<!-- session-facts:start -->\nNew venue fact.\n<!-- session-facts:end -->",
    ].join("\n\n");
    const refreshed = replaceSessionArticleFactBlocks(existing, template);

    expect(refreshed.complete).toBe(true);
    expect(refreshed.body).toContain("Staff introduction.");
    expect(refreshed.body).toContain("Staff transition text.");
    expect(refreshed.body).toContain("New venue fact.");
    expect(refreshed.body).not.toContain("Old venue fact.");

    const unmarked = replaceSessionArticleFactBlocks(
      "Manually written copy without fact markers.",
      template,
    );
    expect(unmarked.complete).toBe(false);
    expect(unmarked.body).toBe("Manually written copy without fact markers.");
  });

  it("does not let an article insert failure escape the post-create best-effort step", async () => {
    const { client } = fakeClient({ failInsert: true });
    await expect(createSessionArticleBestEffort(client as any, SESSION)).resolves.toMatchObject({
      created: false,
    });
  });

  it("rejects hook requests when cron auth returns 401", async () => {
    state.authResponse = new Response("Unauthorized", { status: 401 });
    const handler = (Route.options as any).server.handlers.POST;
    const response = await handler({
      request: new Request("https://ilwirsports.app/api/public/hooks/session-articles", {
        method: "POST",
      }),
    });
    expect(response.status).toBe(401);
  });

  it("keeps the deterministic body and records AI failure status", async () => {
    process.env.LOVABLE_API_KEY = "test-key";
    const seedDb = fakeClient();
    await createSessionArticle(seedDb.client as any, SESSION);
    const seededArticle = seedDb.writes[0].value;
    const { client, updates } = fakeClient({
      pending: [
        {
          id: "article-1",
          ...seededArticle,
          metadata: { ...seededArticle.metadata, ai_status: "pending" },
        },
      ],
      session: SESSION,
    });
    const fetcher = vi.fn(async () => new Response("gateway unavailable", { status: 503 }));

    const result = await processPendingSessionArticles(client as any, { fetcher: fetcher as any });

    expect(result.failed).toBe(1);
    expect(updates).toContainEqual({
      table: "articles",
      value: expect.objectContaining({
        metadata: expect.objectContaining({ ai_status: "failed" }),
      }),
    });
    expect(updates[0].value).not.toHaveProperty("body_md");
  });

  it.each([
    [
      "an enabled saved lineup adds its team count",
      { enabled: true, formation: "1-2-1", team_count: 3 },
      true,
    ],
    [
      "a disabled lineup is ignored (sport default only)",
      { enabled: false, formation: "1-2-1", team_count: 3 },
      false,
    ],
  ])("refresh: %s", async (_label, lineup, expectsTeams) => {
    const seedDb = fakeClient();
    await createSessionArticle(seedDb.client as any, SESSION);
    const seededArticle = seedDb.writes[0].value;
    const { client, updates } = fakeClient({
      pending: [
        {
          id: "article-1",
          ...seededArticle,
          metadata: { ...seededArticle.metadata, ai_status: "done" },
        },
      ],
      session: SESSION,
      lineup,
    });

    await processPendingSessionArticles(client as any);

    const bodies = updates
      .map((u) => u.value?.body_md)
      .filter(Boolean)
      .join("\n");
    if (expectsTeams) {
      expect(bodies).toContain("GK + 1-2-1");
      expect(bodies).toContain("3 teams");
    } else {
      expect(bodies).not.toContain("3 teams");
    }
  });

  it("caps each hook run at twenty total article refresh or backfill items", async () => {
    const seedDb = fakeClient();
    await createSessionArticle(seedDb.client as any, SESSION);
    const seeded = seedDb.writes[0].value;
    const pending = Array.from({ length: 25 }, (_, index) => ({
      ...seeded,
      id: `article-${index}`,
      metadata: { ...seeded.metadata, ai_status: "ready" },
    }));
    const { client } = fakeClient({ pending, session: SESSION });

    const result = await processPendingSessionArticles(client as any);

    expect(result.processed).toBeLessThanOrEqual(20);
    expect(result.processed).toBe(15);
  });

  it("stops starting new items once the run budget is spent, after finishing the first", async () => {
    const seedDb = fakeClient();
    await createSessionArticle(seedDb.client as any, SESSION);
    const seeded = seedDb.writes[0].value;
    const pending = Array.from({ length: 25 }, (_, index) => ({
      ...seeded,
      id: `article-${index}`,
      metadata: { ...seeded.metadata, ai_status: "ready" },
    }));
    const { client, writes } = fakeClient({ pending, session: SESSION });

    const result = await processPendingSessionArticles(client as any, { budgetMs: 0 });

    // One item is always finished, nothing else starts, and no backfill insert runs.
    expect(result.processed).toBe(1);
    expect(
      writes.filter((write) => write.table === "articles" && write.op === "insert"),
    ).toHaveLength(0);
  });

  it("cuts a gateway call off with a timeout signal so one slow response cannot use the whole run", async () => {
    process.env.LOVABLE_API_KEY = "test-key";
    const seedDb = fakeClient();
    await createSessionArticle(seedDb.client as any, SESSION);
    const seeded = seedDb.writes[0].value;
    const { client } = fakeClient({
      pending: [
        { id: "article-1", ...seeded, metadata: { ...seeded.metadata, ai_status: "pending" } },
      ],
      session: SESSION,
    });
    const fetcher = vi.fn(async () => new Response("gateway unavailable", { status: 503 }));

    await processPendingSessionArticles(client as any, { fetcher: fetcher as any });

    expect(fetcher).toHaveBeenCalledTimes(1);
    const init = (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
});
