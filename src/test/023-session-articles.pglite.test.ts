import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026130200_session_articles.sql"),
  "utf8",
);
const SESSION_ONE = "11111111-1111-4111-8111-111111111111";
const SESSION_TWO = "22222222-2222-4222-8222-222222222222";
const ARTICLE_ONE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ARTICLE_TWO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ARTICLE_THREE = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ARTICLE_FOUR = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ARTICLE_FIVE = "ffffffff-ffff-4fff-8fff-ffffffffffff";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE TABLE public.sessions (id uuid PRIMARY KEY);
    CREATE TABLE public.articles (
      id uuid PRIMARY KEY,
      slug text NOT NULL UNIQUE,
      title text NOT NULL,
      status text NOT NULL DEFAULT 'draft'
    );
    GRANT SELECT ON public.articles TO anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.articles TO authenticated;
    GRANT ALL ON public.articles TO service_role;
    ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "Published articles are public"
      ON public.articles FOR SELECT USING (status = 'published');
  `);
  await db.exec(MIGRATION);
  await db.exec(MIGRATION);
});

afterAll(async () => {
  await db?.close();
});

describe("session article relationship migration", () => {
  it("allows only one article for a session while allowing unlinked articles", async () => {
    await db.exec(`INSERT INTO public.sessions (id) VALUES ('${SESSION_ONE}')`);
    await db.exec(`INSERT INTO public.articles (id, slug, title, session_id)
      VALUES ('${ARTICLE_ONE}', 'session-one', 'Session one', '${SESSION_ONE}')`);

    await expect(db.exec(`INSERT INTO public.articles (id, slug, title, session_id)
      VALUES ('${ARTICLE_TWO}', 'session-one-again', 'Session one again', '${SESSION_ONE}')`))
      .rejects.toThrow(/unique constraint/i);

    await db.exec(`INSERT INTO public.articles (id, slug, title, session_id) VALUES
      ('${ARTICLE_THREE}', 'general-one', 'General one', NULL),
      ('${ARTICLE_FOUR}', 'general-two', 'General two', NULL)`);
  });

  it("nulls the article link when its session is deleted", async () => {
    await db.exec(`INSERT INTO public.sessions (id) VALUES ('${SESSION_TWO}')`);
    await db.exec(`INSERT INTO public.articles (id, slug, title, session_id)
      VALUES ('${ARTICLE_FIVE}', 'session-two', 'Session two', '${SESSION_TWO}')`);

    await db.exec(`DELETE FROM public.sessions WHERE id = '${SESSION_TWO}'`);
    const result = await db.query<{ session_id: string | null }>(
      `SELECT session_id FROM public.articles WHERE id = '${ARTICLE_FIVE}'`,
    );
    expect(result.rows[0]?.session_id).toBeNull();
  });

  it("does not let anon create articles", async () => {
    await db.exec("SET ROLE anon");
    try {
      await expect(db.exec(`INSERT INTO public.articles (id, slug, title, session_id)
        VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'anon-article', 'Anon article', NULL)`))
        .rejects.toThrow(/permission denied|row-level security/i);
    } finally {
      await db.exec("RESET ROLE");
    }
  });
});
