/**
 * Spec 023 T27 — marketing email opt-in (consent capture).
 *
 * Runs the NEW migration 20261026130300_marketing_email_consent.sql in PGlite.
 * No live database is touched. Covers: default OFF, own-row-only opt in/out,
 * no client writes to the table, anon has no EXECUTE, unauthenticated raises.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const CONSENT_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026130300_marketing_email_consent.sql"),
  "utf8",
);

const BASE_SCHEMA = `
  DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  DO $$ BEGIN CREATE ROLE service_role NOLOGIN BYPASSRLS; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'service_role')::text
  $$;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  -- Supabase grants EXECUTE on new functions to PUBLIC by default; mirror that so the REVOKE is tested for real.
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO PUBLIC;
`;

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const A = uid(1);
const B = uid(2);

let db: PGlite;

type Role = "authenticated" | "anon" | "service_role";

async function asUser<T>(role: Role, sub: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${sub}', false);` +
      ` SELECT set_config('request.jwt.claim.role', '${role}', false); SET ROLE ${role};`,
  );
  try {
    return await fn();
  } finally {
    await db.exec(
      "RESET ROLE; SELECT set_config('request.jwt.claim.sub', '', false);" +
        " SELECT set_config('request.jwt.claim.role', 'service_role', false);",
    );
  }
}

async function setOptIn(sub: string, optIn: boolean, role: Role = "authenticated") {
  return asUser(role, sub, () =>
    db.query(`SELECT public.set_my_marketing_email_consent($1::boolean)`, [optIn]),
  );
}

async function readOwnRows(sub: string) {
  return asUser(
    "authenticated",
    sub,
    async () =>
      (
        await db.query<{
          user_id: string;
          opted_in: boolean;
          opted_in_at: string | null;
          unsubscribed_at: string | null;
        }>(
          `SELECT user_id, opted_in, opted_in_at, unsubscribed_at FROM public.marketing_email_consent`,
        )
      ).rows,
  );
}

async function serviceRow(userId: string) {
  return asUser(
    "service_role",
    "",
    async () =>
      (
        await db.query<{
          opted_in: boolean;
          opted_in_at: string | null;
          unsubscribed_at: string | null;
        }>(
          `SELECT opted_in, opted_in_at, unsubscribed_at FROM public.marketing_email_consent WHERE user_id = $1`,
          [userId],
        )
      ).rows[0],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  await db.query(`INSERT INTO auth.users (id) VALUES ($1), ($2)`, [A, B]);
  await db.exec(CONSENT_MIGRATION);
});

afterAll(async () => {
  await db.close();
});

describe("marketing email consent (T27)", () => {
  it("default: a user with no row is not opted in (no row = no consent)", async () => {
    const rows = await readOwnRows(A);
    expect(rows).toHaveLength(0);
    expect(await serviceRow(A)).toBeUndefined();
  });

  it("opt in writes the caller's own row with opted_in_at set and no unsubscribe", async () => {
    await setOptIn(A, true);
    const row = await serviceRow(A);
    expect(row.opted_in).toBe(true);
    expect(row.opted_in_at).not.toBeNull();
    expect(row.unsubscribed_at).toBeNull();
    const own = await readOwnRows(A);
    expect(own).toHaveLength(1);
    expect(own[0].user_id).toBe(A);
  });

  it("opt out flips consent off, stamps unsubscribed_at and keeps opted_in_at history", async () => {
    const before = await serviceRow(A);
    await setOptIn(A, false);
    const row = await serviceRow(A);
    expect(row.opted_in).toBe(false);
    expect(row.unsubscribed_at).not.toBeNull();
    expect(row.opted_in_at).toEqual(before.opted_in_at);
  });

  it("re-opting in clears unsubscribed_at so the user is consented again", async () => {
    await setOptIn(A, true);
    const row = await serviceRow(A);
    expect(row.opted_in).toBe(true);
    expect(row.unsubscribed_at).toBeNull();
  });

  it("another user's row is untouched when a different user changes consent", async () => {
    await setOptIn(B, true);
    const bBefore = await serviceRow(B);
    await setOptIn(A, false);
    const bAfter = await serviceRow(B);
    expect(bAfter).toEqual(bBefore);
    expect(bAfter.opted_in).toBe(true);
  });

  it("a user cannot read another user's consent row", async () => {
    const seen = await asUser(
      "authenticated",
      A,
      async () =>
        (
          await db.query<{ user_id: string }>(
            `SELECT user_id FROM public.marketing_email_consent WHERE user_id = $1`,
            [B],
          )
        ).rows,
    );
    expect(seen).toHaveLength(0);
  });

  it("authenticated has no direct write path to the table (RPC only)", async () => {
    await expect(
      asUser("authenticated", A, () =>
        db.query(`UPDATE public.marketing_email_consent SET opted_in = true WHERE user_id = $1`, [
          B,
        ]),
      ),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      asUser("authenticated", A, () =>
        db.query(
          `INSERT INTO public.marketing_email_consent (user_id, opted_in) VALUES ($1, true)`,
          [uid(99)],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });

  it("anon has no EXECUTE on the RPC", async () => {
    await expect(setOptIn("", true, "anon")).rejects.toThrow(/permission denied/i);
  });

  it("an unauthenticated caller (no auth.uid) raises UNAUTHENTICATED and writes nothing", async () => {
    await expect(setOptIn("", true, "authenticated")).rejects.toThrow(/UNAUTHENTICATED/);
    expect((await serviceRow(B)).opted_in).toBe(true);
  });

  it("the RPC is SECURITY DEFINER with a pinned search_path", async () => {
    const res = await db.query<{ prosecdef: boolean; proconfig: string[] | null }>(
      `SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'set_my_marketing_email_consent'`,
    );
    expect(res.rows[0].prosecdef).toBe(true);
    expect(res.rows[0].proconfig ?? []).toContain("search_path=pg_catalog, public");
  });
});
