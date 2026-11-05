// @vitest-environment node
/**
 * 029 T032 — real-PostgreSQL role test for the chat author guard.
 *
 * PGlite proves the SQL logic; this proves the privilege model on a real
 * server: `SET ROLE authenticated` with a real `request.jwt.claims` payload,
 * a BYPASSRLS service role, and the live policy shapes. It runs only against a
 * dedicated disposable database — never production.
 *
 *   ILWIR_CHAT_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:55433/ilwir_029_chat_20261105
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const DATABASE_URL = process.env.ILWIR_CHAT_TEST_DATABASE_URL;
const ENABLED = Boolean(DATABASE_URL);
if (!ENABLED) {
  console.warn(
    "[chat-authority-postgres] SKIP: set ILWIR_CHAT_TEST_DATABASE_URL to a dedicated disposable PostgreSQL database.",
  );
}

const MIGRATION = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261105120000_session_chat_author_binding.sql"),
  "utf8",
);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const HOST = id(1);
const ADMIN = id(2);
const PLAYER = id(3);
const OTHER = id(4);
const SESSION = id(101);
const OTHER_SESSION = id(102);

type Sql = ReturnType<typeof postgres>;

async function asUser(sql: Sql, uid: string | null, role: "authenticated" | "service_role") {
  await sql.unsafe(
    `select set_config('request.jwt.claims', '${uid ? JSON.stringify({ sub: uid, role }) : JSON.stringify({ role })}', false);`,
  );
  await sql.unsafe(`set role ${role};`);
}

async function resetRole(sql: Sql) {
  await sql.unsafe("reset role;");
  await sql.unsafe("select set_config('request.jwt.claims', '', false);");
}

async function expectDenied(
  sql: Sql,
  uid: string | null,
  statement: string,
  code: string,
  role: "authenticated" | "service_role" = "authenticated",
) {
  await asUser(sql, uid, role);
  try {
    await sql.unsafe(statement);
  } catch (error) {
    expect(String((error as Error).message)).toContain(code);
    return;
  } finally {
    await resetRole(sql);
  }
  throw new Error(`expected ${code}, but the statement succeeded`);
}

const insertMessage = (opts: { id: string; author: string; kind?: string; session?: string }) =>
  `insert into public.session_chat_messages (id, session_id, user_id, kind, body)
   values ('${opts.id}', '${opts.session ?? SESSION}', '${opts.author}', '${opts.kind ?? "text"}', 'hello');`;

describe.skipIf(!ENABLED)("029 chat author binding — disposable PostgreSQL", () => {
  let admin: Sql;
  let sql: Sql;

  beforeAll(async () => {
    admin = postgres(DATABASE_URL!, { max: 1, onnotice: () => undefined });
    await admin.unsafe(`
      drop schema if exists public cascade;
      drop schema if exists auth cascade;
      create schema public;
      create schema auth;
      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
      end $$;
      -- Recreating the public schema drops its default USAGE grants. Live
      -- Supabase grants these to both roles; without them every statement
      -- fails at the schema boundary and the trigger is never reached, so a
      -- green "permission denied" would be a false positive.
      grant usage on schema public to authenticated, service_role;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(
          coalesce(
            nullif(current_setting('request.jwt.claim.sub', true), ''),
            nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
          ),
          ''
        )::uuid
      $$;
      grant usage on schema auth to authenticated, service_role;
      grant execute on function auth.uid() to authenticated, service_role;

      create type public.app_role as enum ('admin', 'moderator', 'user');
      create type public.participant_status as enum ('joined', 'waitlist', 'left', 'kicked', 'attended');

      create table public.sessions (
        id uuid primary key,
        host_id uuid not null,
        chat_status text not null default 'active',
        chat_locked_at timestamptz,
        chat_unlocked_until timestamptz
      );
      create table public.user_roles (user_id uuid not null, role public.app_role not null);
      create table public.session_participants (
        session_id uuid not null,
        user_id uuid not null,
        status public.participant_status not null,
        primary key (session_id, user_id)
      );
      create table public.session_chat_messages (
        id uuid primary key,
        session_id uuid not null references public.sessions(id),
        user_id uuid not null,
        kind text not null default 'text',
        body text,
        media_url text,
        deleted_at timestamptz,
        deleted_by uuid,
        is_pinned boolean not null default false,
        is_announcement boolean not null default false,
        created_at timestamptz not null default now()
      );

      create function public.has_role(_user_id uuid, _role public.app_role)
      returns boolean language sql stable security definer set search_path = public as $$
        select exists (select 1 from public.user_roles r where r.user_id = _user_id and r.role = _role)
      $$;
      create function public.is_session_host(_session_id uuid, _user_id uuid)
      returns boolean language sql stable security definer set search_path = public as $$
        select exists (select 1 from public.sessions s where s.id = _session_id and s.host_id = _user_id)
      $$;
      create function public.is_session_chat_open(_session_id uuid, _user_id uuid)
      returns boolean language sql stable security definer set search_path = public as $$
        select exists (
          select 1 from public.sessions s
           where s.id = _session_id and s.chat_status = 'active'
             and (s.chat_locked_at is null or s.chat_unlocked_until > now())
        )
      $$;
      create function public.can_chat_in_session(_session_id uuid, _user_id uuid)
      returns boolean language sql stable security definer set search_path = public as $$
        select exists (select 1 from public.sessions s where s.id = _session_id and s.host_id = _user_id)
            or exists (
              select 1 from public.session_participants p
               where p.session_id = _session_id and p.user_id = _user_id
                 and p.status in ('joined', 'attended')
            )
      $$;

      alter table public.session_chat_messages enable row level security;
      create policy "session_chat read participants" on public.session_chat_messages
        for select to authenticated
        using (
          public.can_chat_in_session(session_id, auth.uid())
          or public.has_role(auth.uid(), 'admin'::public.app_role)
        );
      create policy "session_chat send participants" on public.session_chat_messages
        for insert to authenticated
        with check (
          (user_id = auth.uid() and public.is_session_chat_open(session_id, auth.uid()))
          or public.is_session_host(session_id, auth.uid())
          or public.has_role(auth.uid(), 'admin'::public.app_role)
        );
      create policy "session_chat_messages update own" on public.session_chat_messages
        for update to authenticated
        using (user_id = auth.uid())
        with check (user_id = auth.uid());

      grant select, insert, update on public.session_chat_messages to authenticated;
      grant select, insert, update on public.session_chat_messages to service_role;
      grant select on public.sessions, public.session_participants, public.user_roles to authenticated;

      insert into public.sessions (id, host_id) values ('${SESSION}', '${HOST}'), ('${OTHER_SESSION}', '${OTHER}');
      insert into public.user_roles (user_id, role) values ('${ADMIN}', 'admin');
      insert into public.session_participants (session_id, user_id, status) values ('${SESSION}', '${PLAYER}', 'joined');
    `);
    await admin.unsafe(MIGRATION);
    sql = postgres(DATABASE_URL!, { max: 1, onnotice: () => undefined });
  });

  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await admin?.end({ timeout: 5 });
  });

  it("lets a participant send as themselves and keeps the row visible", async () => {
    await asUser(sql, PLAYER, "authenticated");
    try {
      await sql.unsafe(insertMessage({ id: id(901), author: PLAYER }));
      const rows = await sql.unsafe("select user_id from public.session_chat_messages");
      expect(rows).toHaveLength(1);
      expect(rows[0].user_id).toBe(PLAYER);
    } finally {
      await resetRole(sql);
    }
  });

  it("refuses a host authoring as a player", async () => {
    await expectDenied(sql, HOST, insertMessage({ id: id(902), author: PLAYER }), "CHAT_AUTHOR_MISMATCH");
  });

  it("refuses an admin authoring as a player", async () => {
    await expectDenied(sql, ADMIN, insertMessage({ id: id(903), author: PLAYER }), "CHAT_AUTHOR_MISMATCH");
  });

  it("allows the legitimate own-user host and admin system messages", async () => {
    await asUser(sql, HOST, "authenticated");
    await sql.unsafe(insertMessage({ id: id(904), author: HOST, kind: "system" }));
    await resetRole(sql);
    await asUser(sql, ADMIN, "authenticated");
    await sql.unsafe(insertMessage({ id: id(905), author: ADMIN, kind: "system" }));
    const rows = await sql.unsafe(
      "select user_id, kind from public.session_chat_messages where id in ('" + id(904) + "','" + id(905) + "') order by id",
    );
    await resetRole(sql);
    expect(rows.map((r: any) => ({ user_id: r.user_id, kind: r.kind }))).toEqual([
      { user_id: HOST, kind: "system" },
      { user_id: ADMIN, kind: "system" },
    ]);
  });

  it("allows a service-role write to name the acting host", async () => {
    await asUser(sql, null, "service_role");
    try {
      await sql.unsafe(insertMessage({ id: id(906), author: HOST, kind: "system" }));
      const rows = await sql.unsafe("select user_id from public.session_chat_messages where id = '" + id(906) + "'");
      expect(rows[0].user_id).toBe(HOST);
    } finally {
      await resetRole(sql);
    }
  });

  it("refuses relocating an authored message to another session", async () => {
    await asUser(sql, PLAYER, "authenticated");
    await sql.unsafe(insertMessage({ id: id(907), author: PLAYER }));
    await resetRole(sql);

    await expectDenied(
      sql,
      PLAYER,
      `update public.session_chat_messages set session_id = '${OTHER_SESSION}' where id = '${id(907)}';`,
      "CHAT_MESSAGE_IMMUTABLE",
    );
  });

  it("refuses turning an authored message into a system card", async () => {
    await asUser(sql, PLAYER, "authenticated");
    await sql.unsafe(insertMessage({ id: id(908), author: PLAYER }));
    await resetRole(sql);

    await expectDenied(
      sql,
      PLAYER,
      `update public.session_chat_messages set kind = 'system' where id = '${id(908)}';`,
      "CHAT_MESSAGE_IMMUTABLE",
    );
  });

  it("still allows an author to soft-delete their own message", async () => {
    await asUser(sql, PLAYER, "authenticated");
    await sql.unsafe(insertMessage({ id: id(909), author: PLAYER }));
    await sql.unsafe(
      `update public.session_chat_messages
          set deleted_at = now(), deleted_by = '${PLAYER}', body = null
        where id = '${id(909)}';`,
    );
    const rows = await sql.unsafe("select body, deleted_by from public.session_chat_messages where id = '" + id(909) + "'");
    await resetRole(sql);
    expect(rows[0].body).toBeNull();
    expect(rows[0].deleted_by).toBe(PLAYER);
  });

  it("keeps the guard function out of reach for authenticated", async () => {
    await expectDenied(
      sql,
      PLAYER,
      "select public.guard_session_chat_author();",
      "permission denied",
    );
  });
});
