/**
 * 026 / lane N5 / T050 — `whatsapp_preferences` + `whatsapp_message_log`, executed
 * against PGlite.
 *
 * What is REAL: the whole of
 * supabase/migrations/20261028100000_whatsapp_opt_in_and_log.sql, applied to a
 * database that already has the Supabase roles, an `auth.users` table and
 * `auth.uid()`.
 *
 * What is STUBBED: `auth.uid()` reads a session setting. PGlite is not Supabase,
 * so `anon`, `authenticated` and `service_role` are created here and
 * `service_role` gets BYPASSRLS (Supabase grants it; PGlite does not know that).
 *
 * Evidence class: LOCAL_TESTED (PGlite). Not LIVE_DB_PROVEN.
 *
 * The two boundaries this suite pins:
 *   1. A consent record is the player's own. RLS limits every row to its owner,
 *      and the grants do not hand `authenticated` DELETE — opting out is a flag,
 *      never a row deletion, so the consent trail survives.
 *   2. The message log is an outbound-delivery record that names who was
 *      messaged. No client role may read it. Only `service_role` writes it, and
 *      the unique triple makes a retry a no-op rather than a second message.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const MIGRATION = "supabase/migrations/20261028100000_whatsapp_opt_in_and_log.sql";

const OWNER = "11111111-1111-4111-8111-111111111111";
const STRANGER = "22222222-2222-4222-8222-222222222222";
const SESSION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

let db: PGlite;
let source: string;

/** Run `sql` as `role`, with `auth.uid()` returning `uid`. */
async function asRole<T extends Record<string, unknown> = Record<string, unknown>>(
  role: string,
  uid: string | null,
  sql: string,
): Promise<{ rows: T[] }> {
  await db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false);`);
  await db.exec(`SET ROLE ${role};`);
  try {
    return await db.query<T>(sql);
  } finally {
    await db.exec(`RESET ROLE;`);
  }
}

/** A statement is "refused" when Postgres rejects it for privilege, not for shape. */
async function refused(role: string, uid: string | null, sql: string): Promise<string | null> {
  try {
    await asRole(role, uid, sql);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

async function count(table: string): Promise<number> {
  const r = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${table}`);
  return r.rows[0].n;
}

beforeAll(async () => {
  source = readFileSync(join(root, MIGRATION), "utf8");

  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    ALTER ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    -- Supabase grants these; policies call auth.uid() as the querying role.
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
  `);
  await db.exec(source);

  // Fixture identities live in auth.users, which no client role may write.
  await db.exec(`INSERT INTO auth.users (id) VALUES ('${OWNER}'), ('${STRANGER}');`);
});

describe("whatsapp_preferences — consent is the player's own", () => {
  it("defaults to not opted in, with no consent timestamp", async () => {
    await asRole(
      "service_role",
      null,
      `INSERT INTO public.whatsapp_preferences (user_id) VALUES ('${OWNER}')`,
    );

    const r = await db.query<{ opted_in: boolean; opted_in_at: string | null }>(
      `SELECT opted_in, opted_in_at FROM public.whatsapp_preferences WHERE user_id = '${OWNER}'`,
    );
    expect(r.rows[0].opted_in).toBe(false);
    expect(r.rows[0].opted_in_at).toBeNull();
  });

  it("stamps opted_in_at when the player turns it on, and clears it when they turn it off", async () => {
    const on = await asRole<{ opted_in: boolean; opted_in_at: string | null }>(
      "authenticated",
      OWNER,
      `UPDATE public.whatsapp_preferences SET opted_in = true WHERE user_id = '${OWNER}' RETURNING opted_in, opted_in_at`,
    );
    expect(on.rows[0].opted_in).toBe(true);
    expect(on.rows[0].opted_in_at).not.toBeNull();

    const stamped = on.rows[0].opted_in_at;

    // A client cannot backdate or forge the consent instant: the trigger owns it.
    const forged = await asRole<{ opted_in_at: string | null }>(
      "authenticated",
      OWNER,
      `UPDATE public.whatsapp_preferences
         SET opted_in_at = '2000-01-01T00:00:00Z'
       WHERE user_id = '${OWNER}' RETURNING opted_in_at`,
    );
    expect(forged.rows[0].opted_in_at).toEqual(stamped);

    const off = await asRole<{ opted_in_at: string | null }>(
      "authenticated",
      OWNER,
      `UPDATE public.whatsapp_preferences SET opted_in = false WHERE user_id = '${OWNER}' RETURNING opted_in_at`,
    );
    expect(off.rows[0].opted_in_at).toBeNull();
  });

  it("lets the owner read their own row and nobody else's", async () => {
    await asRole(
      "service_role",
      null,
      `INSERT INTO public.whatsapp_preferences (user_id, opted_in) VALUES ('${STRANGER}', true)`,
    );

    const own = await asRole(
      "authenticated",
      OWNER,
      `SELECT user_id FROM public.whatsapp_preferences ORDER BY user_id`,
    );
    expect(own.rows.map((r) => (r as { user_id: string }).user_id)).toEqual([OWNER]);

    const all = await asRole(
      "service_role",
      null,
      `SELECT count(*)::int AS n FROM public.whatsapp_preferences`,
    );
    expect((all.rows[0] as { n: number }).n).toBe(2);
  });

  it("refuses to let one player write another player's consent", async () => {
    const insertError = await refused(
      "authenticated",
      OWNER,
      `INSERT INTO public.whatsapp_preferences (user_id, opted_in)
       VALUES ('${STRANGER}', false)
       ON CONFLICT (user_id) DO UPDATE SET opted_in = false`,
    );
    expect(insertError).toMatch(/row-level security|new row violates/i);

    // An UPDATE aimed at a row RLS hides simply matches nothing.
    const update = await asRole(
      "authenticated",
      OWNER,
      `UPDATE public.whatsapp_preferences SET opted_in = true WHERE user_id = '${STRANGER}' RETURNING user_id`,
    );
    expect(update.rows).toHaveLength(0);

    const stillOn = await asRole(
      "service_role",
      null,
      `SELECT opted_in FROM public.whatsapp_preferences WHERE user_id = '${STRANGER}'`,
    );
    expect((stillOn.rows[0] as { opted_in: boolean }).opted_in).toBe(true);
  });

  it("gives anon nothing and authenticated no DELETE", async () => {
    expect(
      await refused("anon", null, `SELECT 1 FROM public.whatsapp_preferences LIMIT 1`),
    ).toMatch(/permission denied/i);
    expect(
      await refused(
        "authenticated",
        OWNER,
        `DELETE FROM public.whatsapp_preferences WHERE user_id = '${OWNER}'`,
      ),
    ).toMatch(/permission denied/i);
  });

  it("declares exactly three owner policies", async () => {
    const r = await db.query<{ cmd: string }>(
      `SELECT cmd FROM pg_policies WHERE schemaname = 'public' AND tablename = 'whatsapp_preferences' ORDER BY cmd`,
    );
    expect(r.rows.map((row) => row.cmd).sort()).toEqual(["INSERT", "SELECT", "UPDATE"]);
  });
});

describe("whatsapp_message_log — delivery record, service role only", () => {
  it("is unreadable by any client role", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(
        await refused(role, OWNER, `SELECT 1 FROM public.whatsapp_message_log LIMIT 1`),
      ).toMatch(/permission denied/i);
    }
  });

  it("makes a retry a no-op on the same (user, session, template)", async () => {
    const insert = (template: string) =>
      asRole(
        "service_role",
        null,
        `INSERT INTO public.whatsapp_message_log (kind, session_id, user_id, template, status)
         VALUES ('session_review', '${SESSION}', '${OWNER}', '${template}', 'queued')`,
      );

    await insert("session_review_request");

    let dup: string | null = null;
    try {
      await insert("session_review_request");
    } catch (e) {
      dup = e instanceof Error ? e.message : String(e);
    }
    expect(dup).not.toBeNull();
    expect(dup ?? "").toMatch(/duplicate key value|unique constraint/i);

    await insert("session_review_thanks");
    expect(await count("whatsapp_message_log")).toBe(2);
  });

  it("prunes rows older than 90 days and keeps the rest", async () => {
    await asRole(
      "service_role",
      null,
      `INSERT INTO public.whatsapp_message_log (kind, session_id, user_id, template, status, created_at)
       VALUES ('session_review', '${SESSION}', '${STRANGER}', 'session_review_request', 'sent', now() - interval '91 days'),
              ('session_review', '${SESSION}', '${STRANGER}', 'session_review_thanks', 'sent', now() - interval '89 days')`,
    );

    const pruned = await asRole(
      "service_role",
      null,
      `SELECT public.prune_whatsapp_message_log() AS removed`,
    );
    expect((pruned.rows[0] as { removed: number }).removed).toBe(1);

    const left = await db.query<{ template: string }>(
      `SELECT template FROM public.whatsapp_message_log WHERE user_id = '${STRANGER}' ORDER BY template`,
    );
    expect(left.rows.map((r) => r.template)).toEqual(["session_review_thanks"]);
  });

  it("keeps prune off every client role", async () => {
    for (const role of ["anon", "authenticated"]) {
      expect(await refused(role, OWNER, `SELECT public.prune_whatsapp_message_log()`)).toMatch(
        /permission denied/i,
      );
    }
  });
});

describe("the migration itself", () => {
  it("re-applies cleanly", async () => {
    await db.exec(source);

    const policies = await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_policies WHERE schemaname = 'public' AND tablename = 'whatsapp_preferences'`,
    );
    expect(policies.rows[0].n).toBe(3);
    expect(await count("whatsapp_preferences")).toBe(2);
  });

  it("never touches session_participants", () => {
    expect(source).not.toMatch(/ALTER TABLE\s+public\.session_participants/i);
  });

  it("states its grants explicitly, in both directions", () => {
    expect(source).toContain("REVOKE ALL ON public.whatsapp_preferences FROM PUBLIC, anon;");
    expect(source).toContain(
      "GRANT SELECT, INSERT, UPDATE ON public.whatsapp_preferences TO authenticated;",
    );
    expect(source).toContain(
      "REVOKE ALL ON public.whatsapp_message_log FROM PUBLIC, anon, authenticated;",
    );
    expect(source).toContain("GRANT ALL ON public.whatsapp_message_log TO service_role;");
    expect(source).toMatch(/SET LOCAL lock_timeout = '8s'/);
  });
});
