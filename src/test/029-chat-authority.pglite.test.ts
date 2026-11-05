// @vitest-environment node
/**
 * 029 T032 / FR-005, FR-006, FR-008 — chat author binding.
 *
 * Runs the real migration body against a synthetic PGlite schema that mirrors
 * the live policies and column grants:
 *   INSERT  (user_id = auth.uid() AND is_session_chat_open(...))
 *           OR is_session_host(...) OR has_role(auth.uid(), 'admin')
 *   UPDATE  user_id = auth.uid()
 *
 * The permissive host/admin INSERT branches are exactly why the author check
 * lives in a trigger: a policy cannot bind the author for them.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATION = readFileSync(
  new URL("../../supabase/migrations/20261105120000_session_chat_author_binding.sql", import.meta.url),
  "utf8",
).replace(/^\s*NOTIFY\s+pgrst,\s*'reload schema';\s*$/gm, "");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const ADMIN = id(2);
const PLAYER = id(3);
const OTHER = id(4);
const SESSION = id(101);
const OTHER_SESSION = id(102);

let db: PGlite;

async function as(uid: string | null, sql: string, role = "authenticated") {
  await db.exec(`SELECT set_config('test.uid', '${uid ?? ""}', false);`);
  await db.exec(`SET ROLE ${role};`);
  try {
    return await db.query(sql);
  } finally {
    await db.exec("RESET ROLE;");
  }
}

async function expectDenied(uid: string | null, sql: string, code: string, role = "authenticated") {
  try {
    await as(uid, sql, role);
  } catch (error) {
    expect(String((error as Error).message)).toContain(code);
    return;
  }
  throw new Error(`expected ${code}, but the statement succeeded`);
}

const insertMessage = (opts: {
  id?: string;
  session?: string;
  author: string;
  kind?: string;
  body?: string;
}) =>
  `INSERT INTO public.session_chat_messages (id, session_id, user_id, kind, body)
   VALUES ('${opts.id ?? id(900)}', '${opts.session ?? SESSION}', '${opts.author}',
           '${opts.kind ?? "text"}', '${opts.body ?? "hello"}');`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated;

    CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
    CREATE TYPE public.participant_status AS ENUM ('joined', 'waitlist', 'left', 'kicked', 'attended');

    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY,
      host_id uuid NOT NULL,
      chat_status text NOT NULL DEFAULT 'active',
      chat_locked_at timestamptz,
      chat_unlocked_until timestamptz
    );
    CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE TABLE public.session_participants (
      session_id uuid NOT NULL,
      user_id uuid NOT NULL,
      status public.participant_status NOT NULL,
      PRIMARY KEY (session_id, user_id)
    );
    CREATE TABLE public.session_chat_messages (
      id uuid PRIMARY KEY,
      session_id uuid NOT NULL REFERENCES public.sessions(id),
      user_id uuid NOT NULL,
      kind text NOT NULL DEFAULT 'text',
      body text,
      media_url text,
      deleted_at timestamptz,
      deleted_by uuid,
      is_pinned boolean NOT NULL DEFAULT false,
      is_announcement boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = _user_id AND r.role = _role)
    $$;
    CREATE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id)
    $$;
    CREATE FUNCTION public.is_session_chat_open(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (
        SELECT 1 FROM public.sessions s
         WHERE s.id = _session_id
           AND s.chat_status = 'active'
           AND (s.chat_locked_at IS NULL OR s.chat_unlocked_until > now())
      )
    $$;
    -- Fixture stand-in for the live read predicate: host or joined participant.
    CREATE FUNCTION public.can_chat_in_session(_session_id uuid, _user_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
      SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id)
          OR EXISTS (
            SELECT 1 FROM public.session_participants p
             WHERE p.session_id = _session_id AND p.user_id = _user_id
               AND p.status IN ('joined', 'attended')
          )
    $$;

    ALTER TABLE public.session_chat_messages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY "session_chat read participants" ON public.session_chat_messages
      FOR SELECT TO authenticated
      USING (
        public.can_chat_in_session(session_id, auth.uid())
        OR public.has_role(auth.uid(), 'admin'::public.app_role)
      );
    CREATE POLICY "session_chat send participants" ON public.session_chat_messages
      FOR INSERT TO authenticated
      WITH CHECK (
        (user_id = auth.uid() AND public.is_session_chat_open(session_id, auth.uid()))
        OR public.is_session_host(session_id, auth.uid())
        OR public.has_role(auth.uid(), 'admin'::public.app_role)
      );
    CREATE POLICY "session_chat_messages update own" ON public.session_chat_messages
      FOR UPDATE TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
    GRANT SELECT, INSERT, UPDATE ON public.session_chat_messages TO authenticated;
    GRANT SELECT, INSERT, UPDATE ON public.session_chat_messages TO service_role;
    GRANT SELECT ON public.sessions, public.session_participants, public.user_roles TO authenticated;

    INSERT INTO public.sessions (id, host_id) VALUES ('${SESSION}', '${HOST}'), ('${OTHER_SESSION}', '${OTHER}');
    INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}', 'admin');
    INSERT INTO public.session_participants (session_id, user_id, status)
      VALUES ('${SESSION}', '${PLAYER}', 'joined');
  `);
  await db.exec(MIGRATION);
});

beforeEach(async () => {
  await db.exec("DELETE FROM public.session_chat_messages;");
});

afterAll(async () => {
  await db.close();
});

describe("029 chat author binding", () => {
  it("lets a participant send as themselves", async () => {
    await as(PLAYER, insertMessage({ author: PLAYER, id: id(901) }));
    const { rows } = await as(PLAYER, "SELECT user_id FROM public.session_chat_messages");
    expect(rows).toHaveLength(1);
    expect((rows[0] as { user_id: string }).user_id).toBe(PLAYER);
  });

  it("refuses a host who authors a message as a player", async () => {
    await expectDenied(HOST, insertMessage({ author: PLAYER, id: id(902) }), "CHAT_AUTHOR_MISMATCH");
    const { rows } = await as(HOST, "SELECT id FROM public.session_chat_messages");
    expect(rows).toHaveLength(0);
  });

  it("refuses an admin who authors a message as a player", async () => {
    await expectDenied(ADMIN, insertMessage({ author: PLAYER, id: id(903) }), "CHAT_AUTHOR_MISMATCH");
  });

  it("keeps the legitimate host and admin system messages working", async () => {
    await as(HOST, insertMessage({ author: HOST, kind: "system", id: id(904) }));
    await as(ADMIN, insertMessage({ author: ADMIN, kind: "system", id: id(905) }));
    const { rows } = await as(HOST, "SELECT user_id, kind FROM public.session_chat_messages ORDER BY id");
    expect(rows).toEqual([
      { user_id: HOST, kind: "system" },
      { user_id: ADMIN, kind: "system" },
    ]);
  });

  it("keeps service-role system writes able to name the acting user", async () => {
    await as(null, insertMessage({ author: HOST, kind: "system", id: id(906) }), "service_role");
    const { rows } = await as(null, "SELECT user_id FROM public.session_chat_messages", "service_role");
    expect(rows).toEqual([{ user_id: HOST }]);
  });

  it("refuses to relocate an authored message to another session", async () => {
    await as(PLAYER, insertMessage({ author: PLAYER, id: id(907) }));
    await expectDenied(
      PLAYER,
      `UPDATE public.session_chat_messages SET session_id = '${OTHER_SESSION}' WHERE id = '${id(907)}';`,
      "CHAT_MESSAGE_IMMUTABLE",
    );
    const { rows } = await as(PLAYER, "SELECT session_id FROM public.session_chat_messages");
    expect(rows).toEqual([{ session_id: SESSION }]);
  });

  it("refuses to turn an authored message into a system card", async () => {
    await as(PLAYER, insertMessage({ author: PLAYER, id: id(908) }));
    await expectDenied(
      PLAYER,
      `UPDATE public.session_chat_messages SET kind = 'system' WHERE id = '${id(908)}';`,
      "CHAT_MESSAGE_IMMUTABLE",
    );
  });

  it("refuses to reassign authorship on update", async () => {
    await as(PLAYER, insertMessage({ author: PLAYER, id: id(909) }));
    await expectDenied(
      PLAYER,
      `UPDATE public.session_chat_messages SET user_id = '${OTHER}' WHERE id = '${id(909)}';`,
      "CHAT_MESSAGE_IMMUTABLE",
    );
  });

  it("still allows an author to soft-delete their own message", async () => {
    await as(PLAYER, insertMessage({ author: PLAYER, id: id(910) }));
    await as(
      PLAYER,
      `UPDATE public.session_chat_messages
          SET deleted_at = now(), deleted_by = '${PLAYER}', body = NULL
        WHERE id = '${id(910)}';`,
    );
    const { rows } = await as(PLAYER, "SELECT body, deleted_by FROM public.session_chat_messages");
    expect(rows).toEqual([{ body: null, deleted_by: PLAYER }]);
  });

  it("keeps RLS refusing an update to somebody else's message", async () => {
    await as(PLAYER, insertMessage({ author: PLAYER, id: id(911) }));
    await as(OTHER, `UPDATE public.session_chat_messages SET body = 'hijacked' WHERE id = '${id(911)}';`);
    const { rows } = await as(PLAYER, "SELECT body FROM public.session_chat_messages");
    expect(rows).toEqual([{ body: "hello" }]);
  });
});
