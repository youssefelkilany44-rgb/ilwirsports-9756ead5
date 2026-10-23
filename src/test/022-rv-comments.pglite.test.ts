/**
 * 022 / lane RV / T145 — article comments and reactions, executed against PGlite.
 *
 * The migration is exercised as SQL with a small fixture for the existing
 * articles, auth, roles, and audit tables. This is LOCAL_TESTED evidence only.
 */
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261022098000_article_comments_reactions.sql";
const migrationPath = join(root, MIGRATION);
const sql = existsSync(migrationPath) ? readFileSync(migrationPath, "utf8") : "";

const AUTHOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const MODERATOR = "33333333-3333-4333-8333-333333333333";
const ARTICLE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ARTICLE_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let db: PGlite;

async function asActor(userId: string | null, role = "authenticated") {
  await db.exec("RESET ROLE;");
  await db.query("SELECT set_config('test.uid', $1, false)", [userId ?? ""]);
  await db.exec(`SET ROLE ${role};`);
}

async function addArticle(id = ARTICLE, status = "published") {
  await db.query(
    `INSERT INTO public.articles (id, slug, title, status, published_at)
     VALUES ($1::uuid, $2, $3, $4, CASE WHEN $4 = 'published' THEN now() ELSE NULL END)`,
    [id, id === ARTICLE ? "article-one" : "article-two", "Article", status],
  );
}

async function comment(articleId = ARTICLE, body = "A useful and respectful article comment.") {
  return db.query<{ comment_id: string }>(
    `SELECT public.submit_article_comment($1::uuid, $2::text) AS comment_id`,
    [articleId, body],
  );
}

async function seedComment({
  id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  articleId = ARTICLE,
  userId = AUTHOR,
  body = "A visible comment.",
  status = "visible",
  moderatedBy,
  moderationReason,
  moderatedAt,
}: {
  id?: string;
  articleId?: string;
  userId?: string;
  body?: string;
  status?: string;
  moderatedBy?: string;
  moderationReason?: string;
  moderatedAt?: string;
} = {}) {
  await db.query(
    `INSERT INTO public.article_comments
      (id, article_id, user_id, body, status, moderated_by, moderation_reason, moderated_at)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::uuid, $7, $8::timestamptz)`,
    [id, articleId, userId, body, status, moderatedBy ?? null, moderationReason ?? null, moderatedAt ?? null],
  );
  return id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TYPE public.app_role AS ENUM ('admin','super_admin','moderator','store_manager','tournament_manager','user');
    CREATE TABLE public.user_roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.articles (
      id uuid PRIMARY KEY, slug text NOT NULL UNIQUE, title text NOT NULL,
      status text NOT NULL, published_at timestamptz
    );
    CREATE TABLE public.admin_audit_log (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, action text NOT NULL,
      resource_type text NOT NULL, resource_id text NOT NULL,
      metadata jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND (role = _role OR (_role = 'admin'::public.app_role AND role = 'super_admin'::public.app_role)))
    $$;
    GRANT SELECT ON public.articles TO anon, authenticated;
    GRANT SELECT ON public.admin_audit_log TO authenticated;
  `);
  await db.exec(sql);
});

beforeEach(async () => {
  await db.exec("RESET ROLE;");
  await db.exec(`
    DELETE FROM public.article_comment_reports;
    DELETE FROM public.article_reactions;
    DELETE FROM public.article_comments;
    DELETE FROM public.article_comment_rate_limits;
    DELETE FROM public.admin_audit_log;
    DELETE FROM public.articles;
    DELETE FROM public.user_roles;
    DELETE FROM auth.users;
    INSERT INTO auth.users (id) VALUES ('${AUTHOR}'), ('${OTHER}'), ('${MODERATOR}');
    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${AUTHOR}', 'user'), ('${OTHER}', 'user'), ('${MODERATOR}', 'moderator');
  `);
});

describe("article comment submission", () => {
  it("stores the signed-in author and rejects direct client writes", async () => {
    await addArticle();
    await asActor(AUTHOR);
    const { rows } = await comment();
    const saved = await db.query<{ user_id: string; article_id: string; body: string }>(
      `SELECT user_id, article_id, body FROM public.article_comments WHERE id = $1::uuid`,
      [rows[0].comment_id],
    );
    expect(saved.rows[0]).toMatchObject({ user_id: AUTHOR, article_id: ARTICLE });

    await expect(
      db.query(
        `INSERT INTO public.article_comments (article_id, user_id, body) VALUES ($1::uuid, $2::uuid, 'forged')`,
        [ARTICLE, OTHER],
      ),
    ).rejects.toThrow();
  });

  it("rejects anonymous, unpublished, unsafe, and malformed comments", async () => {
    await addArticle();
    await addArticle(ARTICLE_2, "draft");
    await asActor(null, "anon");
    await expect(comment()).rejects.toThrow();
    await asActor(AUTHOR);
    await expect(comment(ARTICLE_2)).rejects.toThrow();
    await expect(comment(ARTICLE, "Email me at player@example.com")).rejects.toThrow();
    await expect(comment(ARTICLE, "Call me on +60 12-345 6789")).rejects.toThrow();
    await expect(comment(ARTICLE, "This was shit")).rejects.toThrow();
    await expect(comment(ARTICLE, "   ")).rejects.toThrow();
  });

  it("enforces the per-user hourly rate limit with the friendly error, not a check violation", async () => {
    await addArticle();
    await asActor(AUTHOR);
    for (let i = 0; i < 5; i += 1) await comment();
    await expect(comment()).rejects.toThrow(/comment_rate_limited/);
    await expect(comment()).rejects.not.toThrow(/check constraint/);

    // The refused sixth call rolls back its own bucket increment: still 5 stored.
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ comment_count: number }>(
      `SELECT comment_count FROM public.article_comment_rate_limits WHERE user_id = $1::uuid`,
      [AUTHOR],
    );
    expect(rows).toEqual([{ comment_count: 5 }]);
  });

  it("accepts an ordinary date in a comment", async () => {
    await addArticle();
    await asActor(AUTHOR);
    await expect(comment(ARTICLE, "Played on 22/10/2026, a great guide.")).resolves.toBeDefined();
  });

  it("refuses a run of nine or more digits, including when split by single spaces or dashes", async () => {
    await addArticle();
    await asActor(AUTHOR);
    for (const body of ["Call 0123456789 now", "Ring 0123 4567 89 later"]) {
      await expect(comment(ARTICLE, body)).rejects.toThrow();
    }
  });

  it("keeps the rate-limit counter in the range 0 and up, with no upper bound at the table", async () => {
    await db.exec("RESET ROLE;");
    await db.query(
      `INSERT INTO public.article_comment_rate_limits (user_id, window_start, comment_count) VALUES ($1::uuid, now(), 6)`,
      [AUTHOR],
    );
    await expect(
      db.query(
        `INSERT INTO public.article_comment_rate_limits (user_id, window_start, comment_count) VALUES ($1::uuid, now() - interval '1 hour', -1)`,
        [AUTHOR],
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it("indexes article_comments by user_id", async () => {
    await db.exec("RESET ROLE;");
    const { rows } = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'article_comments'`,
    );
    expect(rows.map((row) => row.indexname)).toContain("article_comments_user_idx");
  });
});

describe("article comment and reaction RLS", () => {
  it("exposes only visible comments on published articles to public readers", async () => {
    await addArticle();
    await addArticle(ARTICLE_2);
    const visible = await seedComment();
    await seedComment({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", articleId: ARTICLE_2, status: "hidden" });
    await seedComment({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", articleId: ARTICLE_2, userId: OTHER, status: "flagged" });
    await asActor(null, "anon");
    const { rows } = await db.query<{ id: string }>(`SELECT id FROM public.article_comments ORDER BY id`);
    expect(rows.map((row) => row.id)).toEqual([visible]);
  });

  it("lets the author and staff read their own or moderated comments", async () => {
    await addArticle();
    const own = await seedComment({ status: "hidden" });
    const other = await seedComment({ id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", userId: OTHER, status: "hidden" });
    await asActor(AUTHOR);
    const authorRows = await db.query<{ id: string }>(`SELECT id FROM public.article_comments ORDER BY id`);
    expect(authorRows.rows.map((row) => row.id)).toEqual([own]);
    await asActor(MODERATOR);
    const staffRows = await db.query<{ id: string }>(`SELECT id FROM public.article_comments ORDER BY id`);
    expect(staffRows.rows.map((row) => row.id)).toEqual([own, other].sort());
  });

  it("keeps moderation metadata out of anon and ordinary authenticated reads", async () => {
    await addArticle();
    const visible = await seedComment({
      moderatedBy: MODERATOR,
      moderationReason: "Reviewed by staff",
      moderatedAt: "2026-10-23T06:00:00Z",
    });

    await asActor(null, "anon");
    const anonPublic = await db.query<{ id: string; body: string; status: string }>(
      `SELECT id, body, status FROM public.article_comments WHERE id = $1::uuid`,
      [visible],
    );
    expect(anonPublic.rows[0]).toMatchObject({ id: visible, body: "A visible comment.", status: "visible" });
    await expect(
      db.query(`SELECT moderated_by, moderation_reason, moderated_at FROM public.article_comments WHERE id = $1::uuid`, [visible]),
    ).rejects.toThrow();

    await asActor(OTHER);
    const authenticatedPublic = await db.query<{ id: string; body: string; status: string }>(
      `SELECT id, body, status FROM public.article_comments WHERE id = $1::uuid`,
      [visible],
    );
    expect(authenticatedPublic.rows[0]).toMatchObject({ id: visible, body: "A visible comment.", status: "visible" });
    await expect(
      db.query(`SELECT moderated_by, moderation_reason, moderated_at FROM public.article_comments WHERE id = $1::uuid`, [visible]),
    ).rejects.toThrow();

    await asActor(null, "service_role");
    const serviceRows = await db.query<{ moderated_by: string; moderation_reason: string; moderated_at: string }>(
      `SELECT moderated_by, moderation_reason, moderated_at FROM public.article_comments WHERE id = $1::uuid`,
      [visible],
    );
    expect(serviceRows.rows[0]).toMatchObject({ moderated_by: MODERATOR, moderation_reason: "Reviewed by staff" });
  });

  it("stores one reaction per authenticated user and blocks anonymous reactions", async () => {
    await addArticle();
    await asActor(AUTHOR);
    const first = await db.query<{ reacted: boolean }>(`SELECT public.react_to_article($1::uuid) AS reacted`, [ARTICLE]);
    const second = await db.query<{ reacted: boolean }>(`SELECT public.react_to_article($1::uuid) AS reacted`, [ARTICLE]);
    expect(first.rows[0].reacted).toBe(true);
    expect(second.rows[0].reacted).toBe(false);
    await asActor(null, "anon");
    await expect(db.query(`SELECT public.react_to_article($1::uuid)`, [ARTICLE])).rejects.toThrow();
  });
});

describe("article comment reporting and moderation", () => {
  it("accepts one report per other user and writes an audited staff moderation", async () => {
    await addArticle();
    const commentId = await seedComment();
    await asActor(OTHER);
    const report = await db.query<{ report_id: string }>(
      `SELECT public.report_article_comment($1::uuid, $2::text) AS report_id`,
      [commentId, "Contains private contact details"],
    );
    await expect(
      db.query(`SELECT public.report_article_comment($1::uuid, $2::text)`, [commentId, "Repeated report"]),
    ).rejects.toThrow();
    await asActor(MODERATOR);
    await db.query(`SELECT public.moderate_article_comment($1::uuid, 'hidden', $2::text)`, [commentId, "Contact details reported"]);
    const saved = await db.query<{ status: string }>(`SELECT status FROM public.article_comments WHERE id = $1::uuid`, [commentId]);
    const audit = await db.query<{ action: string; resource_type: string; resource_id: string; actor_id: string }>(
      `SELECT action, resource_type, resource_id, actor_id FROM public.admin_audit_log`,
    );
    expect(report.rows[0].report_id).toBeTruthy();
    expect(saved.rows[0].status).toBe("hidden");
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({ action: "article_comment.moderated", resource_type: "article_comment", resource_id: commentId, actor_id: MODERATOR });
  });

  it("rejects unauthenticated, non-staff, invalid-status, and missing-reason moderation", async () => {
    await addArticle();
    const commentId = await seedComment();
    await asActor(null, "anon");
    await expect(db.query(`SELECT public.moderate_article_comment($1::uuid, 'hidden', 'reason')`, [commentId])).rejects.toThrow();
    await asActor(OTHER);
    await expect(db.query(`SELECT public.moderate_article_comment($1::uuid, 'hidden', 'reason')`, [commentId])).rejects.toThrow();
    await asActor(MODERATOR);
    await expect(db.query(`SELECT public.moderate_article_comment($1::uuid, 'deleted', 'reason')`, [commentId])).rejects.toThrow();
    await expect(db.query(`SELECT public.moderate_article_comment($1::uuid, 'hidden', ' ')`, [commentId])).rejects.toThrow();
  });
});

describe("article social migration contract", () => {
  it("keeps all writes behind RPCs and grants execution only to authenticated", () => {
    expect(sql).toMatch(/ALTER TABLE public\.article_comments ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/ALTER TABLE public\.article_reactions ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.article_comments FROM PUBLIC, anon, authenticated/i);
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.article_reactions FROM PUBLIC, anon, authenticated/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.submit_article_comment\([\s\S]*?\) TO authenticated/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.moderate_article_comment\([\s\S]*?\) TO authenticated/i);
    expect(sql).toMatch(/article_comment_rate_limits/i);
  });
});
