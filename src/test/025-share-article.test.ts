// 025 S009 — share_article handler. The real handler runs against an in-memory articles table. The fake honours
// eq / lte filters and the select column list, so the test proves the query contract (published and already due
// only) and that private columns never reach the output.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import tool from "@/lib/mcp/tools/share-article";

const db = vi.hoisted(() => ({ articles: [] as Array<Record<string, any>>, readError: false }));

vi.mock("@/lib/mcp/tools/_admin", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/mcp/tools/_admin")>();
  return {
    ...real,
    supabaseForUser: () => ({
      from: (table: string) => {
        const filters: Array<(r: Record<string, any>) => boolean> = [];
        let columns: string[] | null = null;
        const c: any = {};
        c.select = (cols: string) => {
          columns = cols.split(",").map((s) => s.trim());
          return c;
        };
        c.eq = (col: string, v: unknown) => {
          filters.push((r) => r[col] === v);
          return c;
        };
        c.lte = (col: string, v: string) => {
          filters.push((r) => r[col] != null && Date.parse(r[col]) <= Date.parse(v));
          return c;
        };
        c.maybeSingle = async () => {
          if (db.readError) return { data: null, error: { message: "boom" } };
          const row = (table === "articles" ? db.articles : []).find((r) => filters.every((f) => f(r)));
          if (!row) return { data: null, error: null };
          const picked = columns ? Object.fromEntries(columns.map((k) => [k, row[k]])) : row;
          return { data: picked, error: null };
        };
        return c;
      },
    }),
  };
});

const PUBLISHED = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  slug: "ramadan-training-week",
  title: "Ramadan training week",
  excerpt: "Train well while fasting.",
  status: "published",
  published_at: "2026-10-01T10:00:00.000Z",
  hero_url: "/images/articles/ramadan.webp",
  // Private columns the output must never carry.
  internal_notes: "owner only: do not share",
  created_by: "staff-user-id",
  readiness_score: 91,
};

async function run(slug: string) {
  const parsed = z.object((tool as any).inputSchema).parse({ slug });
  return (tool as any).handler(parsed, {} as any);
}

beforeEach(() => {
  db.articles = [{ ...PUBLISHED }];
  db.readError = false;
});

describe("025 S009 share_article", () => {
  it("a published, already-due article returns its public URL, OG card and share links", async () => {
    const result = await run("ramadan-training-week");

    expect(result.isError).toBeFalsy();
    const out = result.structuredContent;
    expect(out.article_url).toBe("https://ilwirsports.app/blog/ramadan-training-week");
    expect(out.og_image).toBe("https://ilwirsports.app/images/articles/ramadan.webp");
    expect(out.og_card).toEqual({
      title: "Ramadan training week",
      description: "Train well while fasting.",
      image: "https://ilwirsports.app/images/articles/ramadan.webp",
      url: "https://ilwirsports.app/blog/ramadan-training-week",
    });
    expect(out.links.whatsapp).toContain(encodeURIComponent("https://ilwirsports.app/blog/ramadan-training-week"));
    expect(out.links.x).toContain("x.com/intent/post");
  });

  it("uses the default OG image when the article has no hero", async () => {
    db.articles[0].hero_url = null;

    const result = await run("ramadan-training-week");

    expect(result.structuredContent.og_image).toBe("https://ilwirsports.app/og-default.jpg?v=3");
  });

  it("a draft slug returns not_found, never the draft", async () => {
    db.articles[0].status = "draft";

    const result = await run("ramadan-training-week");

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("not_found");
  });

  it("a published slug with a future published_at returns not_found until it is due", async () => {
    db.articles[0].published_at = "2999-01-01T00:00:00.000Z";

    const result = await run("ramadan-training-week");

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("not_found");
  });

  it("an unknown slug returns not_found", async () => {
    const result = await run("no-such-article");

    expect(result.structuredContent.error.code).toBe("not_found");
  });

  it("a read error is reported as a read failure, not as a found article", async () => {
    db.readError = true;

    const result = await run("ramadan-training-week");

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("article_read_failed");
  });

  it("the output carries no private or internal field, even when the row has them", async () => {
    const result = await run("ramadan-training-week");
    const text = JSON.stringify(result);

    expect(text).not.toContain("owner only");
    expect(text).not.toContain("staff-user-id");
    expect(text).not.toContain("readiness_score");
    expect(text).not.toContain("art-1");
    expect(text).not.toContain(PUBLISHED.id);
  });
});
