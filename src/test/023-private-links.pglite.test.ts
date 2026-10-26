/**
 * Spec 023 T11 — private session links (FR-012).
 *
 * Runs the NEW migrations 20261026130000_session_lineup.sql (for the shared
 * active-player helper) and 20261026130100_session_private_links.sql in PGlite.
 * No live database is touched. The base schema mirrors the live objects these
 * migrations depend on; join_session is a stub (see the lineup test).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const LINEUP_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026130000_session_lineup.sql"),
  "utf8",
);
const PRIVATE_LINKS_MIGRATION = readFileSync(
  join(process.cwd(), "supabase/migrations/20261026130100_session_private_links.sql"),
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
  CREATE TYPE public.app_role AS ENUM ('admin');
  CREATE TYPE public.session_visibility AS ENUM ('public', 'private', 'club');
  CREATE TYPE public.session_status AS ENUM ('scheduled', 'live', 'completed', 'cancelled');
  CREATE TYPE public.participant_status AS ENUM ('joined', 'waitlist', 'left', 'kicked', 'attended');
  CREATE TYPE public.payment_review_status AS ENUM ('pending', 'approved', 'rejected');
  CREATE TABLE public.sessions (
    id uuid PRIMARY KEY,
    host_id uuid NOT NULL REFERENCES auth.users(id),
    title text NOT NULL DEFAULT 'session',
    visibility public.session_visibility NOT NULL DEFAULT 'public',
    status public.session_status NOT NULL DEFAULT 'scheduled',
    capacity integer NOT NULL DEFAULT 10,
    end_at timestamptz,
    joins_locked boolean NOT NULL DEFAULT false
  );
  CREATE TABLE public.session_participants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id),
    status public.participant_status NOT NULL DEFAULT 'joined',
    joined_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, user_id)
  );
  CREATE TABLE public.participant_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id),
    status public.payment_review_status NOT NULL DEFAULT 'pending',
    UNIQUE (session_id, user_id)
  );
  CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
  CREATE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
    AS $$ SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id) $$;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  GRANT SELECT ON public.sessions, public.session_participants, public.participant_payments
    TO anon, authenticated, service_role;
`;

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = uid(10);
const P1 = uid(11);
const LEFT = uid(15);
const WAITING = uid(16);
const OUTSIDER = uid(14);
const SESSION = uid(500);
const GOOD_LINK = "https://chat.whatsapp.com/ABCDEFGHIJKL";

let db: PGlite;

type Role = "authenticated" | "anon" | "service_role";

async function asUser<T>(role: Role, sub: string | undefined, fn: () => Promise<T>): Promise<T> {
  await db.exec(
    `RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${sub ?? ""}', false);` +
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

async function readLinks(sub: string | undefined, role: Role = "authenticated") {
  return asUser(role, sub, async () =>
    (
      await db.query<{ whatsapp_group_url: string }>(
        `SELECT whatsapp_group_url FROM public.session_private_links WHERE session_id = $1`,
        [SESSION],
      )
    ).rows,
  );
}

async function setLink(sub: string, url: string | null) {
  return asUser("authenticated", sub, async () =>
    (
      await db.query<{ r: unknown }>(
        `SELECT public.host_set_session_whatsapp_link($1::uuid, $2::text) AS r`,
        [SESSION, url],
      )
    ).rows[0].r,
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(BASE_SCHEMA);
  for (const user of [HOST, P1, LEFT, WAITING, OUTSIDER]) {
    await db.query(`INSERT INTO auth.users (id) VALUES ($1)`, [user]);
  }
  await db.query(
    `INSERT INTO public.sessions (id, host_id, status, end_at) VALUES ($1, $2, 'scheduled', now() + interval '1 day')`,
    [SESSION, HOST],
  );
  await db.query(
    `INSERT INTO public.session_participants (session_id, user_id, status) VALUES
       ($1, $2, 'joined'), ($1, $3, 'left'), ($1, $4, 'waitlist')`,
    [SESSION, P1, LEFT, WAITING],
  );
  await db.exec(LINEUP_MIGRATION);
  await db.exec(PRIVATE_LINKS_MIGRATION);
});

afterAll(async () => {
  await db?.close();
});

describe("session_private_links schema and grants (FR-012)", () => {
  it("enables RLS and gives clients read only, no direct write", async () => {
    const rls = await db.query<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.session_private_links'::regclass`,
    );
    expect(rls.rows[0].relrowsecurity).toBe(true);
    await expect(
      asUser("authenticated", HOST, () =>
        db.query(
          `INSERT INTO public.session_private_links (session_id, whatsapp_group_url) VALUES ($1, $2)`,
          [SESSION, GOOD_LINK],
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("who can read the WhatsApp group link", () => {
  it("the host can read it", async () => {
    await expect(setLink(HOST, GOOD_LINK)).resolves.toEqual({ session_id: SESSION, saved: true });
    await expect(readLinks(HOST)).resolves.toEqual([{ whatsapp_group_url: GOOD_LINK }]);
  });

  it("an active player (joined) can read it", async () => {
    await expect(readLinks(P1)).resolves.toEqual([{ whatsapp_group_url: GOOD_LINK }]);
  });

  it("a left player does not read it", async () => {
    await expect(readLinks(LEFT)).resolves.toEqual([]);
  });

  it("a waitlisted player does not read it", async () => {
    await expect(readLinks(WAITING)).resolves.toEqual([]);
  });

  it("an outsider does not read it", async () => {
    await expect(readLinks(OUTSIDER)).resolves.toEqual([]);
  });

  it("anon has no read grant at all", async () => {
    await expect(readLinks(undefined, "anon")).rejects.toThrow(/permission denied/i);
  });
});

describe("writing the link (host or staff only, https WhatsApp invite only)", () => {
  it("refuses a bad URL: http, another host, a short code, a trailing path", async () => {
    for (const bad of [
      "http://chat.whatsapp.com/ABCDEFGHIJKL",
      "https://example.com/ABCDEFGHIJKL",
      "https://chat.whatsapp.com/short",
      "https://chat.whatsapp.com/ABCDEFGHIJKL/extra",
      "javascript:alert(1)",
    ]) {
      await expect(setLink(HOST, bad)).rejects.toThrow(/INVALID_LINK/);
    }
    // The stored link is unchanged by the refused writes.
    await expect(readLinks(HOST)).resolves.toEqual([{ whatsapp_group_url: GOOD_LINK }]);
  });

  it("the table itself refuses a bad URL even when written directly (CHECK)", async () => {
    await expect(
      db.query(
        `INSERT INTO public.session_private_links (session_id, whatsapp_group_url) VALUES ($1, $2)`,
        [uid(501), "http://chat.whatsapp.com/ABCDEFGHIJKL"],
      ),
    ).rejects.toThrow(/check constraint/i);
  });

  it("a player who is not the host is refused with NOT_HOST", async () => {
    await expect(setLink(P1, "https://chat.whatsapp.com/ZZZZZZZZZZZZ")).rejects.toThrow(/NOT_HOST/);
    await expect(readLinks(HOST)).resolves.toEqual([{ whatsapp_group_url: GOOD_LINK }]);
  });

  it("an empty value removes the link for everyone", async () => {
    await expect(setLink(HOST, null)).resolves.toEqual({ session_id: SESSION, saved: false });
    await expect(readLinks(P1)).resolves.toEqual([]);
  });
});
