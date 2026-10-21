// @vitest-environment node
// 021 T060 / FR-047 (SES-FR-11 current-session share identity; PIP 03:S2.4). The shipped migration 20261007200000
// (session_slug_aliases plus the archive and guard triggers) runs unmodified on PGlite. Proven here: a retired link
// keeps resolving to the same session, a retired URL cannot be taken by another session, and aliases are not readable
// by clients. The TypeScript resolver (resolveSessionSlug) and the OG 5-minute header are not executed here; see todo.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const S1 = id(101);
const S2 = id(102);
const SLUG_A = "sat-night-9pm";
const SLUG_B = "sat-night-10pm";
const SLUG_C = "sat-night-11pm";

let db: PGlite;

async function aliasTarget(slug: string): Promise<string | undefined> {
  return (await db.query<{ session_id: string }>(
    `SELECT session_id FROM public.session_slug_aliases WHERE slug = '${slug}';`,
  )).rows[0]?.session_id;
}
async function currentSlug(sessionId: string): Promise<string> {
  return (await db.query<{ slug: string }>(`SELECT slug FROM public.sessions WHERE id = '${sessionId}';`)).rows[0].slug;
}

async function seed(): Promise<void> {
  await db.exec(`
    TRUNCATE public.session_slug_aliases, public.sessions CASCADE;
    INSERT INTO public.sessions (id, host_id, title, slug) VALUES
      ('${S1}', '${HOST}', 'Saturday night', '${SLUG_A}'),
      ('${S2}', '${HOST}', 'Other session', 'sunday-league');
  `);
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE public.sessions (id uuid PRIMARY KEY, host_id uuid NOT NULL, title text NOT NULL, slug text);
    CREATE UNIQUE INDEX sessions_slug_unique ON public.sessions (slug);
  `);
  await db.exec(migration("20261007200000_session_slug_aliases.sql"));
}, 60_000);
beforeEach(async () => { await seed(); });
afterAll(async () => { await db?.close(); });

describe("VER sessions T060 — current-session share identity (SES-FR-11)", () => {
  it("after the host renames the URL, the retired link still resolves to the same session", async () => {
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_B}' WHERE id = '${S1}';`);
    expect(await currentSlug(S1)).toBe(SLUG_B);
    expect(await aliasTarget(SLUG_A)).toBe(S1);
  });

  it("a second rename keeps every retired link on the same session, and the newest URL is the current one", async () => {
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_B}' WHERE id = '${S1}';`);
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_C}' WHERE id = '${S1}';`);
    expect(await currentSlug(S1)).toBe(SLUG_C);
    expect(await aliasTarget(SLUG_A)).toBe(S1);
    expect(await aliasTarget(SLUG_B)).toBe(S1);
  });

  it("another session cannot take a retired URL, on update or on insert, so no shared link is hijacked", async () => {
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_B}' WHERE id = '${S1}';`);
    await expect(db.exec(`UPDATE public.sessions SET slug = '${SLUG_A}' WHERE id = '${S2}';`)).rejects.toThrow(/SLUG_TAKEN/);
    await expect(db.exec(`INSERT INTO public.sessions (id, host_id, title, slug) VALUES ('${id(103)}', '${HOST}', 'New', '${SLUG_A}');`))
      .rejects.toThrow(/SLUG_TAKEN/);
    expect(await currentSlug(S2)).toBe("sunday-league");
    expect(await aliasTarget(SLUG_A)).toBe(S1);
  });

  it("the host can return to one of its own retired URLs, which frees that alias row and keeps the other", async () => {
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_B}' WHERE id = '${S1}';`);
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_A}' WHERE id = '${S1}';`);
    expect(await currentSlug(S1)).toBe(SLUG_A);
    expect(await aliasTarget(SLUG_A)).toBeUndefined();
    expect(await aliasTarget(SLUG_B)).toBe(S1);
  });

  it("retired URLs are not readable by anon or authenticated, so resolution stays server-side", async () => {
    await db.exec(`UPDATE public.sessions SET slug = '${SLUG_B}' WHERE id = '${S1}';`);
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`SELECT set_config('test.uid', '${HOST}', false); SET ROLE ${role};`);
      try {
        await expect(db.query("SELECT slug FROM public.session_slug_aliases;")).rejects.toThrow(/permission denied/);
      } finally {
        await db.exec("RESET ROLE;");
      }
    }
  });

  // BLOCKED (SES-FR-11 reader and OG): resolveSessionSlug (src/lib/slug.functions.ts) runs through the TanStack
  // server-function runtime and the service-role client, so it cannot run in a unit file without a served app.
  // The OG cache target is a literal in src/routes/api.public.og.session.$sessionId.ts (max-age=300, s-maxage=600);
  // the browser-visible five-minute header needs a served response, not a unit call.
  it.todo("BLOCKED: resolveSessionSlug returns the current session for a retired slug through the server-function runtime (needs a served app and a service-role fixture)");
  it.todo("BLOCKED: the session OG response carries the five-minute refresh target (needs the served route; literal observed in api.public.og.session.$sessionId.ts)");
});
