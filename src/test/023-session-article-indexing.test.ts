/**
 * Spec 023 indexing lane — session story AI gateway, IndexNow, and the public
 * noindex rules. Red first, then green. Expected values are literal, not
 * recomputed from the code under test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSessionArticle, processPendingSessionArticles, sessionArticleWindowOffset } from "@/lib/session-article/automation.server";
import { APP_ORIGIN } from "@/lib/routes";

vi.mock("@/lib/admin-articles.functions", () => ({
  buildReadinessReport: vi.fn(async () => ({ score: 80 })),
}));

const SESSION_ID = "sess-1";
const VENUE_ID = "venue-1";
const SLUG = "monday-futsal";
const AI_INTRO = "Players arrived early and kept the warm-up simple.";

type Row = Record<string, any>;

function getPath(row: Row, column: string): any {
  if (column.includes("->>")) {
    const [base, key] = column.split("->>");
    return (row[base] as Row | undefined)?.[key];
  }
  return row[column];
}

/**
 * Minimal PostgREST-like fake. Filters, ordering, ranges, counts and writes are
 * applied to in-memory rows so the real processing code runs unchanged.
 */
function fakeDb(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = JSON.parse(JSON.stringify(seed));
  const updates: Array<{ table: string; payload: Row }> = [];
  let nextId = 1;
  const client = {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let order: { column: string; ascending: boolean } | null = null;
      let limit: number | null = null;
      let range: [number, number] | null = null;
      let single = false;
      let mode: "select" | "insert" | "update" = "select";
      let payload: any = null;
      const rows = () => tables[table] ?? (tables[table] = []);

      const builder: any = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          filters.push((row) => String(getPath(row, column)) === String(value));
          return builder;
        },
        neq: (column: string, value: unknown) => {
          filters.push((row) => String(getPath(row, column)) !== String(value));
          return builder;
        },
        in: (column: string, values: unknown[]) => {
          filters.push((row) => values.map(String).includes(String(getPath(row, column))));
          return builder;
        },
        is: (column: string, value: unknown) => {
          filters.push((row) => (value === null ? getPath(row, column) == null : getPath(row, column) === value));
          return builder;
        },
        not: (column: string, _op: string, value: unknown) => {
          filters.push((row) => (value === null ? getPath(row, column) != null : true));
          return builder;
        },
        gte: (column: string, value: string) => {
          filters.push((row) => Date.parse(getPath(row, column)) >= Date.parse(value));
          return builder;
        },
        lt: (column: string, value: string) => {
          filters.push((row) => Date.parse(getPath(row, column)) < Date.parse(value));
          return builder;
        },
        order: (column: string, options?: { ascending?: boolean }) => {
          order = { column, ascending: options?.ascending !== false };
          return builder;
        },
        limit: (n: number) => {
          limit = n;
          return builder;
        },
        range: (from: number, to: number) => {
          range = [from, to];
          return builder;
        },
        maybeSingle: () => {
          single = true;
          return builder;
        },
        insert: (value: Row) => {
          mode = "insert";
          payload = value;
          return builder;
        },
        update: (value: Row) => {
          mode = "update";
          payload = value;
          updates.push({ table, payload: value });
          return builder;
        },
        then: (resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) => {
          let result: { data: any; count?: number; error: unknown };
          if (mode === "insert") {
            const id = `art-${nextId++}`;
            const row = { id, updated_at: new Date().toISOString(), ...payload };
            rows().push(row);
            if (table === "articles" && row.session_id) {
              const session = (tables.sessions ?? []).find((s) => s.id === row.session_id);
              if (session) session.articles = [{ id }];
            }
            result = { data: null, error: null };
          } else if (mode === "update") {
            for (const row of rows().filter((r) => filters.every((f) => f(r)))) {
              const next = { ...row, ...payload };
              if (payload.metadata) next.metadata = { ...payload.metadata };
              Object.assign(row, next);
            }
            result = { data: null, error: null };
          } else {
            let matched = rows().filter((row) => filters.every((f) => f(row)));
            const count = matched.length;
            if (order) {
              const o = order as { column: string; ascending: boolean };
              matched = [...matched].sort((a, b) => {
                const left = getPath(a, o.column);
                const right = getPath(b, o.column);
                const cmp = left < right ? -1 : left > right ? 1 : 0;
                return o.ascending ? cmp : -cmp;
              });
            }
            if (range) matched = matched.slice(range[0], range[1] + 1);
            if (limit !== null) matched = matched.slice(0, limit);
            result = { data: single ? matched[0] ?? null : matched, count, error: null };
          }
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return { client, tables, updates };
}

// Past venue sessions are already linked to a story, so the backfill never creates extra gateway calls.
const PAST_SESSION = (id: string, status = "completed") => ({
  id,
  articles: [{ id: `story-${id}` }],
  title: `Past ${id}`,
  slug: `past-${id}`,
  sport_id: "sport-1",
  venue_id: VENUE_ID,
  visibility: "public",
  status,
  start_at: "2026-09-01T12:00:00Z",
  end_at: "2026-09-01T14:00:00Z",
});

function seed(options: { pastVenueSessions?: number; visibility?: string } = {}) {
  const past = Array.from({ length: options.pastVenueSessions ?? 3 }, (_, i) => PAST_SESSION(`past-${i + 1}`));
  return fakeDb({
    sessions: [
      {
        id: SESSION_ID,
        host_id: null,
        sport_id: "sport-1",
        title: "Monday futsal",
        slug: SLUG,
        start_at: "2026-10-05T12:00:00Z",
        end_at: "2026-10-05T14:00:00Z",
        status: "completed",
        visibility: options.visibility ?? "public",
        venue_id: VENUE_ID,
        venue_name: "City Futsal Court",
        venue_address: "12 Jalan Example",
        city: "Kuala Lumpur",
        capacity: 12,
        fee_cents: 0,
        currency: "MYR",
        play_format: "5v5",
      },
      ...past,
    ],
    venues: [{ id: VENUE_ID, name: "City Futsal Court", address: "12 Jalan Example", city: "Kuala Lumpur", maps_link: null }],
    sports: [{ id: "sport-1", name: "Futsal", slug: "futsal" }],
    articles: [],
  });
}

function aiReply(status = 200): typeof fetch {
  return (async () => {
    if (status !== 200) return new Response("{}", { status });
    const content = JSON.stringify({ intro: AI_INTRO, section_glue: [] });
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}

function countingFetch(factory: () => typeof fetch) {
  const impl = factory();
  const fn = vi.fn(impl as any);
  return fn;
}

function okIndexNow(): typeof fetch {
  return (async () => new Response("", { status: 200 })) as unknown as typeof fetch;
}

function failIndexNow(): typeof fetch {
  return (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
}

async function createArticle(db: ReturnType<typeof seed>) {
  const session = db.tables.sessions.find((s) => s.id === SESSION_ID)!;
  await createSessionArticle(db.client as any, session);
  return db.tables.articles[0];
}

function makeRetryDue(db: ReturnType<typeof seed>) {
  const article = db.tables.articles[0];
  article.metadata = { ...article.metadata, ai_retry_after: new Date(Date.now() - 1000).toISOString() };
}

describe("023 indexing 1 — AI gateway failures are classified, kept safe, and backed off", () => {
  let savedKey: string | undefined;
  beforeEach(() => {
    savedKey = process.env.LOVABLE_API_KEY;
    process.env.LOVABLE_API_KEY = "test-key";
  });
  afterEach(() => {
    if (savedKey === undefined) delete process.env.LOVABLE_API_KEY;
    else process.env.LOVABLE_API_KEY = savedKey;
  });

  it("a 402 records credits_exhausted, keeps the template live, and sets a future retry time", async () => {
    const db = seed();
    await createArticle(db);
    const fetcher = countingFetch(() => aiReply(402));
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });

    const article = db.tables.articles[0];
    expect(article.metadata.ai_status).toBe("failed");
    expect(article.metadata.ai_error).toBe("credits_exhausted");
    expect(article.metadata.ai_attempts).toBe(1);
    expect(Date.parse(article.metadata.ai_retry_after)).toBeGreaterThan(Date.now());
    expect(article.status).toBe("published");
    expect(article.body_md).toContain("## ");
    expect(article.body_md).not.toContain(AI_INTRO);
    expect(article.metadata.indexable).not.toBe(true);
  });

  it("does not call the gateway again while the retry window is open", async () => {
    const db = seed();
    await createArticle(db);
    const fetcher = countingFetch(() => aiReply(402));
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retries once the window has passed and records a 429 as rate_limited", async () => {
    const db = seed();
    await createArticle(db);
    await processPendingSessionArticles(db.client as any, { fetcher: countingFetch(() => aiReply(402)), indexNowFetcher: okIndexNow(), maxItems: 5 });
    makeRetryDue(db);
    const fetcher = countingFetch(() => aiReply(429));
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(db.tables.articles[0].metadata.ai_error).toBe("rate_limited");
    expect(db.tables.articles[0].metadata.ai_attempts).toBe(2);
  });

  it("a missing LOVABLE_API_KEY records missing_api_key without calling the gateway", async () => {
    delete process.env.LOVABLE_API_KEY;
    const db = seed();
    await createArticle(db);
    const fetcher = countingFetch(() => aiReply(200));
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });
    expect(fetcher).not.toHaveBeenCalled();
    expect(db.tables.articles[0].metadata.ai_error).toBe("missing_api_key");
    expect(db.tables.articles[0].metadata.ai_status).toBe("failed");
  });

  it("stops after the fifth failed attempt with retries_exhausted instead of retrying forever", async () => {
    const db = seed();
    await createArticle(db);
    const fetcher = countingFetch(() => aiReply(503));
    for (let attempt = 1; attempt <= 5; attempt++) {
      makeRetryDue(db);
      await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });
    }
    expect(fetcher).toHaveBeenCalledTimes(5);
    expect(db.tables.articles[0].metadata.ai_error).toBe("retries_exhausted");
    makeRetryDue(db);
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: okIndexNow(), maxItems: 5 });
    expect(fetcher).toHaveBeenCalledTimes(5);
  });
});

describe("023 indexing 2 — IndexNow pings once when a session story becomes indexable", () => {
  let savedKey: string | undefined;
  beforeEach(() => {
    savedKey = process.env.LOVABLE_API_KEY;
    process.env.LOVABLE_API_KEY = "test-key";
  });
  afterEach(() => {
    if (savedKey === undefined) delete process.env.LOVABLE_API_KEY;
    else process.env.LOVABLE_API_KEY = savedKey;
  });

  it("submits the article URL once on the flip to indexable and marks it submitted", async () => {
    const db = seed();
    await createArticle(db);
    const indexNow = vi.fn(okIndexNow());
    await processPendingSessionArticles(db.client as any, { fetcher: countingFetch(() => aiReply(200)), indexNowFetcher: indexNow as any, maxItems: 5 });

    expect(db.tables.articles[0].metadata.indexable).toBe(true);
    expect(indexNow).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String((indexNow.mock.calls[0] as any[])[1].body));
    expect(body.urlList).toEqual([`${APP_ORIGIN}/blog/${SLUG}`]);
    expect(typeof db.tables.articles[0].metadata.indexnow_submitted_at).toBe("string");
  });

  it("does not ping again on later runs or refreshes of the same URL", async () => {
    const db = seed();
    await createArticle(db);
    const indexNow = vi.fn(okIndexNow());
    const fetcher = countingFetch(() => aiReply(200));
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: indexNow as any, maxItems: 5 });
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: indexNow as any, maxItems: 5 });
    await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: indexNow as any, maxItems: 5 });
    expect(indexNow).toHaveBeenCalledTimes(1);
  });

  it("never pings for a thin story (fewer than three past venue sessions)", async () => {
    const db = seed({ pastVenueSessions: 1 });
    await createArticle(db);
    const indexNow = vi.fn(okIndexNow());
    await processPendingSessionArticles(db.client as any, { fetcher: countingFetch(() => aiReply(200)), indexNowFetcher: indexNow as any, maxItems: 5 });
    expect(db.tables.articles[0].metadata.indexable).toBe(false);
    expect(indexNow).not.toHaveBeenCalled();
  });

  it("never pings for a private session", async () => {
    const db = seed({ visibility: "private" });
    await createArticle(db);
    const indexNow = vi.fn(okIndexNow());
    await processPendingSessionArticles(db.client as any, { fetcher: countingFetch(() => aiReply(200)), indexNowFetcher: indexNow as any, maxItems: 5 });
    expect(indexNow).not.toHaveBeenCalled();
  });

  it("retries a failed ping at most three times, then stops", async () => {
    const db = seed();
    await createArticle(db);
    const indexNow = vi.fn(failIndexNow());
    const fetcher = countingFetch(() => aiReply(200));
    for (let run = 1; run <= 5; run++) {
      await processPendingSessionArticles(db.client as any, { fetcher, indexNowFetcher: indexNow as any, maxItems: 5 });
    }
    expect(indexNow).toHaveBeenCalledTimes(3);
    expect(db.tables.articles[0].metadata.indexnow_submitted_at).toBeUndefined();
  });
});

describe("023 indexing 3 — session stories are not caught by the unenriched product noindex rule", () => {
  it("creates session stories with enriched:true so getPublicArticle's product rule cannot fire", async () => {
    const db = seed();
    await createArticle(db);
    const meta = db.tables.articles[0].metadata;
    expect(meta.enriched).toBe(true);
    // Mirrors admin-articles.functions.ts is_unenriched_product_article.
    expect(meta.auto === true && meta.enriched !== true).toBe(false);
  });

  it("normalizes an existing session story that was written without enriched", async () => {
    const db = seed();
    await createArticle(db);
    delete db.tables.articles[0].metadata.enriched;
    await processPendingSessionArticles(db.client as any, { fetcher: countingFetch(() => aiReply(402)), indexNowFetcher: okIndexNow(), maxItems: 5 });
    expect(db.tables.articles[0].metadata.enriched).toBe(true);
  });
});

describe("Spec036 R32 — stable article timestamps and fair read-only background inspection", () => {
  const countArticleUpdates = (db: ReturnType<typeof seed>) =>
    db.updates.filter((entry) => entry.table === "articles").length;

  it("does not UPDATE a ready story on every subsequent cron with identical source facts", async () => {
    const db = seed();
    const previous = process.env.LOVABLE_API_KEY;
    process.env.LOVABLE_API_KEY = "test-key";
    try {
      await createArticle(db);
      await processPendingSessionArticles(db.client as any, {
        fetcher: aiReply(200), indexNowFetcher: okIndexNow(), maxItems: 1,
      });
      expect(db.tables.articles[0].metadata.ai_status).toBe("ready");
      const count = countArticleUpdates(db);
      const timestamp = db.tables.articles[0].updated_at;
      await processPendingSessionArticles(db.client as any, {
        fetcher: aiReply(200), indexNowFetcher: okIndexNow(), maxItems: 1,
      });
      await processPendingSessionArticles(db.client as any, {
        fetcher: aiReply(200), indexNowFetcher: okIndexNow(), maxItems: 1,
      });
      expect(countArticleUpdates(db)).toBe(count);
      expect(db.tables.articles[0].updated_at).toBe(timestamp);
    } finally {
      if (previous === undefined) delete process.env.LOVABLE_API_KEY;
      else process.env.LOVABLE_API_KEY = previous;
    }
  });

  it("does not UPDATE private skipped stories after the first legitimate state transition", async () => {
    const db = seed({ visibility: "private" });
    await createArticle(db);
    await processPendingSessionArticles(db.client as any, {
      fetcher: aiReply(200), indexNowFetcher: okIndexNow(), maxItems: 1,
    });
    expect(db.tables.articles[0].status).toBe("draft");
    expect(db.tables.articles[0].metadata.index_reason).toBe("private_session");
    const count = countArticleUpdates(db);
    await processPendingSessionArticles(db.client as any, {
      fetcher: aiReply(200), indexNowFetcher: okIndexNow(), maxItems: 1,
    });
    expect(countArticleUpdates(db)).toBe(count);
  });

  it("does not UPDATE a failed AI job while its retry window is not yet due", async () => {
    const db = seed();
    const previous = process.env.LOVABLE_API_KEY;
    process.env.LOVABLE_API_KEY = "test-key";
    try {
      await createArticle(db);
      const fetcher = countingFetch(() => aiReply(429));
      await processPendingSessionArticles(db.client as any, {
        fetcher, indexNowFetcher: okIndexNow(), maxItems: 1,
      });
      expect(db.tables.articles[0].metadata.ai_status).toBe("failed");
      const count = countArticleUpdates(db);
      await processPendingSessionArticles(db.client as any, {
        fetcher, indexNowFetcher: okIndexNow(), maxItems: 1,
      });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(countArticleUpdates(db)).toBe(count);
    } finally {
      if (previous === undefined) delete process.env.LOVABLE_API_KEY;
      else process.env.LOVABLE_API_KEY = previous;
    }
  });

  it("rotates all 50 records without writes when a read-only batch processes 15 stories", () => {
    const total = 50, batch = 15, anchor = 24 * 60 * 10 * 60_000;
    const visited = new Set<number>();
    for (let tick = 0; tick < 10; tick++) {
      const offset = sessionArticleWindowOffset(total, batch, anchor + tick * 10 * 60_000);
      for (let i = offset; i < Math.min(total, offset + batch); i++) visited.add(i);
    }
    expect(visited.size).toBe(total);
    expect(sessionArticleWindowOffset(1, 15, anchor)).toBe(0);
    expect(sessionArticleWindowOffset(50, 15, Number.NaN)).toBe(0);
  });
});

describe("Spec036 R32 — owner-edited session recaps remain locked", () => {
  it("flags changed source facts without rewriting the owner's title, body, FAQ or publish status", async () => {
    const db = seed();
    await createArticle(db);
    const article = db.tables.articles[0];
    article.metadata = {
      ...article.metadata,
      auto: false,
      ai_status: "manual_locked",
      facts_hash: "owner-previous-facts",
    };
    article.title = "Owner-authored recap — keep this title";
    article.body_md = "# My own recap\n\n<!-- session-facts:start -->\nMy manual details\n<!-- session-facts:end -->";
    article.faq = [{ q: "Owner question?", a: "Owner's own answer." }];
    const baseline = { title: article.title, body_md: article.body_md, faq: JSON.stringify(article.faq), status: article.status };
    const denyAiFetch = vi.fn(async () => { throw new Error("Locked article must not call an AI provider"); });
    await processPendingSessionArticles(db.client as any, {
      maxItems: 1, fetcher: denyAiFetch as any, indexNowFetcher: okIndexNow(),
    });
    expect(article.title).toBe(baseline.title);
    expect(article.body_md).toBe(baseline.body_md);
    expect(JSON.stringify(article.faq)).toBe(baseline.faq);
    expect(article.status).toBe(baseline.status);
    expect(article.metadata.facts_hash).toBe("owner-previous-facts");
    expect(article.metadata.facts_stale).toBe(true);
    expect(article.metadata.pending_facts_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(article.metadata.ai_status).toBe("manual_locked");
    expect(denyAiFetch).not.toHaveBeenCalled();

    const priorUpdates = db.updates.length;
    await processPendingSessionArticles(db.client as any, {
      maxItems: 1, fetcher: denyAiFetch as any, indexNowFetcher: okIndexNow(),
    });
    expect(db.updates.length).toBe(priorUpdates);
    expect(article.body_md).toBe(baseline.body_md);
    expect(denyAiFetch).not.toHaveBeenCalled();
  });
});
