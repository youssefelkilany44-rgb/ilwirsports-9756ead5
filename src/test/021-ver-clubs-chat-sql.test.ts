// @vitest-environment node
// 021 T061 / FR-047 (CLB-FR-09 chat role and schema truth; PIP 04:C1.4). Runs the shipped chat migration
// 20260904120000_club_chat_schema.sql unmodified on PGlite, with the shipped is_club_member (20260510100008) and the
// latest is_club_admin (20260616212848) bodies extracted byte-for-byte. Stubs, with the shipped column names:
// roles, auth.uid(), auth.users, profiles, clubs, the club_role enum, club_members and user_blocks (DDL at
// 20260519155106 lines 12-20, FKs to profiles kept). ASSUMPTION (flagged): Supabase default privileges grant EXECUTE on
// public functions to authenticated; the stub grants it explicitly after the shipped REVOKE of PUBLIC and anon.
// Evidence class: LOCAL_RUNTIME_PROVEN on shipped SQL text (PGlite's PostgreSQL engine). Not a live Supabase check.
// DEFECT DC1 (it.fails tests below): the sender's and an admin's soft delete is refused by RLS, although the policy
// and src/lib/club-chat.functions.ts (soft-delete update, lines 556-568) intend it to succeed. Deferred follow-up: owner.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const MIGRATIONS = new URL("../../supabase/migrations/", import.meta.url);
// Shipped text, with a leading UTF-8 byte-order mark removed (PGlite rejects it as a syntax error).
const migration = (file: string) => readFileSync(new URL(file, MIGRATIONS), "utf8").replace(/^﻿/, "");

// Returns one shipped function statement, from its header to the closing `$$;`, unchanged.
function shippedFunction(file: string, header: string): string {
  const match = new RegExp(`${header}[\\s\\S]*?\\$\\$;`, "i").exec(migration(file));
  if (!match) throw new Error(`shipped function not found in ${file}: ${header}`);
  return match[0];
}

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OWNER = id(1);
const ADMIN = id(3);
const MEMBER = id(2);
const SENDER_B = id(4);
const OUTSIDER = id(5);
const CLUB = id(100);
const CHANNEL = id(200);
const MSG_MEMBER = id(300);
const MSG_OTHER = id(301);

let db: PGlite;

// Runs SQL as the authenticated role for one user, with auth.uid() set, and always resets the role.
async function as(uid: string, sql: string): Promise<any[]> {
  await db.exec(`SELECT set_config('test.uid', '${uid}', false);`);
  await db.exec("SET ROLE authenticated;");
  try {
    return (await db.query(sql)).rows as any[];
  } finally {
    await db.exec("RESET ROLE;");
  }
}

async function messageDeletedAt(messageId: string): Promise<unknown> {
  return (await db.query<{ deleted_at: unknown }>(
    `SELECT deleted_at FROM public.club_chat_messages WHERE id = '${messageId}';`,
  )).rows[0]?.deleted_at ?? null;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE TABLE public.profiles (id uuid PRIMARY KEY);
    CREATE TYPE public.club_role AS ENUM ('owner', 'admin', 'member');
    CREATE TABLE public.clubs (id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES auth.users(id));
    CREATE TABLE public.club_members (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      role public.club_role NOT NULL DEFAULT 'member',
      joined_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (club_id, user_id)
    );
    CREATE TABLE public.user_blocks (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
      reason text,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (blocker_id, blocked_id),
      CHECK (blocker_id <> blocked_id)
    );
    GRANT SELECT ON public.user_blocks TO authenticated;
  `);
  // Shipped helper bodies, byte-identical. is_club_member is from 20260510100008; is_club_admin is the latest
  // definition (20260616212848, owner-record OR club_members role owner/admin).
  await db.exec(shippedFunction("20260510100008_38c3c6cc-1060-4223-9939-275b12961428.sql", "create or replace function public\\.is_club_member\\("));
  await db.exec(shippedFunction("20260616212848_10f2d18e-e7d8-480f-ae64-d87f683b1c0a.sql", "CREATE OR REPLACE FUNCTION public\\.is_club_admin\\("));
  // Shipped ACL statements (20260510164804 lines 6-7), then the flagged assumption: authenticated keeps EXECUTE.
  await db.exec(`
    REVOKE EXECUTE ON FUNCTION public.is_club_admin(uuid, uuid) FROM PUBLIC, anon;
    REVOKE EXECUTE ON FUNCTION public.is_club_member(uuid, uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.is_club_admin(uuid, uuid) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.is_club_member(uuid, uuid) TO authenticated;
  `);
  await db.exec(migration("20260904120000_club_chat_schema.sql"));
}, 60_000);

beforeEach(async () => {
  await db.exec(`
    DELETE FROM public.club_chat_reports; DELETE FROM public.club_chat_moderation_logs;
    DELETE FROM public.club_chat_messages; DELETE FROM public.club_chat_channels;
    DELETE FROM public.club_member_mutes; DELETE FROM public.user_blocks;
    DELETE FROM public.club_members; DELETE FROM public.clubs;
    DELETE FROM public.profiles; DELETE FROM auth.users;
    INSERT INTO auth.users (id) VALUES ('${OWNER}'), ('${ADMIN}'), ('${MEMBER}'), ('${SENDER_B}'), ('${OUTSIDER}');
    INSERT INTO public.profiles (id) VALUES ('${OWNER}'), ('${ADMIN}'), ('${MEMBER}'), ('${SENDER_B}'), ('${OUTSIDER}');
    INSERT INTO public.clubs (id, owner_id) VALUES ('${CLUB}', '${OWNER}');
    INSERT INTO public.club_members (club_id, user_id, role) VALUES
      ('${CLUB}', '${OWNER}', 'owner'), ('${CLUB}', '${ADMIN}', 'admin'),
      ('${CLUB}', '${MEMBER}', 'member'), ('${CLUB}', '${SENDER_B}', 'member');
    INSERT INTO public.club_chat_channels (id, club_id, enabled) VALUES ('${CHANNEL}', '${CLUB}', true);
    INSERT INTO public.club_chat_messages (id, channel_id, sender_id, body) VALUES
      ('${MSG_MEMBER}', '${CHANNEL}', '${MEMBER}', 'member message'),
      ('${MSG_OTHER}', '${CHANNEL}', '${SENDER_B}', 'other message');
  `);
});
afterAll(async () => { await db?.close(); });

describe("VER clubs T061 — club chat read and write authority (CLB-FR-09, C1.4)", () => {
  it("anon has no chat table or helper-function access, while authenticated keeps the table read (ACL control)", async () => {
    const rows = (await db.query<Record<string, boolean>>(`
      SELECT has_table_privilege('anon', 'public.club_chat_messages', 'SELECT') AS anon_messages,
             has_function_privilege('anon', 'public.is_club_member(uuid,uuid)', 'EXECUTE') AS anon_member_fn,
             has_table_privilege('authenticated', 'public.club_chat_messages', 'SELECT') AS auth_messages;
    `)).rows[0];
    expect(rows).toEqual({ anon_messages: false, anon_member_fn: false, auth_messages: true });
  });

  it("a member reads the enabled channel and its messages; an outsider reads neither, and cannot see a body by id", async () => {
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_channels;")).toHaveLength(1);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_messages;")).toHaveLength(2);
    expect(await as(OUTSIDER, "SELECT id FROM public.club_chat_channels;")).toHaveLength(0);
    expect(await as(OUTSIDER, "SELECT id FROM public.club_chat_messages;")).toHaveLength(0);
    expect(await as(OUTSIDER, `SELECT body FROM public.club_chat_messages WHERE id = '${MSG_MEMBER}';`)).toEqual([]);
    // Negative control: the same member row is readable by a member, so the empty result is the boundary, not a broken query.
    expect(await as(MEMBER, `SELECT body FROM public.club_chat_messages WHERE id = '${MSG_MEMBER}';`)).toEqual([{ body: "member message" }]);
  });

  it("a disabled channel is hidden from plain members, while a club admin and the owner still read it", async () => {
    await db.exec(`UPDATE public.club_chat_channels SET enabled = false WHERE id = '${CHANNEL}';`);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_channels;")).toHaveLength(0);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_messages;")).toHaveLength(0);
    expect(await as(ADMIN, "SELECT id FROM public.club_chat_channels;")).toHaveLength(1);
    expect(await as(ADMIN, "SELECT id FROM public.club_chat_messages;")).toHaveLength(2);
    expect(await as(OWNER, "SELECT id FROM public.club_chat_channels;")).toHaveLength(1);
  });

  it("a muted member cannot post while the mute runs, keeps reading, and can post again once muted_until has passed", async () => {
    await db.exec(`INSERT INTO public.club_member_mutes (club_id, user_id, muted_until) VALUES ('${CLUB}', '${MEMBER}', now() + interval '1 day');`);
    await expect(as(MEMBER, `INSERT INTO public.club_chat_messages (channel_id, sender_id, body) VALUES ('${CHANNEL}', '${MEMBER}', 'while muted');`))
      .rejects.toThrow(/row-level security/);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_channels;")).toHaveLength(1);
    await db.exec(`UPDATE public.club_member_mutes SET muted_until = now() - interval '1 minute' WHERE user_id = '${MEMBER}';`);
    await as(MEMBER, `INSERT INTO public.club_chat_messages (channel_id, sender_id, body) VALUES ('${CHANNEL}', '${MEMBER}', 'after mute');`);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.club_chat_messages WHERE body = 'after mute';`)).rows[0].n).toBe(1);
  });

  it("a sender cannot post as another member, and an outsider cannot post at all; a member posting as self is allowed (control)", async () => {
    await expect(as(MEMBER, `INSERT INTO public.club_chat_messages (channel_id, sender_id, body) VALUES ('${CHANNEL}', '${SENDER_B}', 'spoof');`))
      .rejects.toThrow(/row-level security/);
    await expect(as(OUTSIDER, `INSERT INTO public.club_chat_messages (channel_id, sender_id, body) VALUES ('${CHANNEL}', '${OUTSIDER}', 'intrude');`))
      .rejects.toThrow(/row-level security/);
    await as(MEMBER, `INSERT INTO public.club_chat_messages (channel_id, sender_id, body) VALUES ('${CHANNEL}', '${MEMBER}', 'own post');`);
    expect((await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.club_chat_messages WHERE body = 'own post';`)).rows[0].n).toBe(1);
  });

  it("a blocked sender's messages are hidden from the blocker only; the owner, who blocks nobody, still reads them", async () => {
    await db.exec(`INSERT INTO public.user_blocks (blocker_id, blocked_id) VALUES ('${MEMBER}', '${SENDER_B}');`);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_messages;")).toEqual([{ id: MSG_MEMBER }]);
    expect(await as(OWNER, "SELECT id FROM public.club_chat_messages;")).toHaveLength(2);
  });

  // Observed behaviour (pass). The shipped policy names the sender and admins, yet a direct soft delete is refused.
  it("observed: the sender's and an admin's direct soft delete are both refused with a row-level-security error, and no row changes", async () => {
    await expect(as(MEMBER, `UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_MEMBER}';`))
      .rejects.toThrow(/row-level security/);
    await expect(as(ADMIN, `UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_OTHER}';`))
      .rejects.toThrow(/row-level security/);
    expect(await messageDeletedAt(MSG_MEMBER)).toBeNull();
    expect(await messageDeletedAt(MSG_OTHER)).toBeNull();
  });

  // DEFECT DC1, intended assertion: the sender may soft-delete their own message (policy club_chat_messages_soft_delete).
  it.fails("DEFECT DC1 (CLB-FR-09): the sender's own soft delete persists", async () => {
    await as(MEMBER, `UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_MEMBER}';`);
    expect(await messageDeletedAt(MSG_MEMBER)).not.toBeNull();
  });

  // DEFECT DC1, intended assertion: an admin's moderation delete persists (club-chat.functions.ts soft-delete update).
  it.fails("DEFECT DC1 (CLB-FR-09): an admin's moderation soft delete persists", async () => {
    await as(ADMIN, `UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_OTHER}';`);
    expect(await messageDeletedAt(MSG_OTHER)).not.toBeNull();
  });

  // Isolation control: the only change is a test-only permissive SELECT policy. If the same sender update then succeeds,
  // the refusal above comes from the implicit SELECT visibility check on the updated row, not from the UPDATE policy.
  it("isolation control: with a test-only permissive SELECT policy present, the same sender soft delete succeeds", async () => {
    await db.exec(`CREATE POLICY "test only: read all messages" ON public.club_chat_messages FOR SELECT TO authenticated USING (true);`);
    try {
      await as(MEMBER, `UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_MEMBER}';`);
      expect(await messageDeletedAt(MSG_MEMBER)).not.toBeNull();
    } finally {
      await db.exec(`DROP POLICY "test only: read all messages" ON public.club_chat_messages;`);
    }
  });

  it("a soft-deleted message cannot be undone by its sender, a peer member's update changes nothing, and a deleted message leaves the feed", async () => {
    await db.exec(`UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_MEMBER}';`);
    // The shipped WITH CHECK (deleted_at IS NOT NULL) refuses the undo, so the value must not persist.
    await as(MEMBER, `UPDATE public.club_chat_messages SET deleted_at = NULL WHERE id = '${MSG_MEMBER}';`).catch(() => undefined);
    expect(await messageDeletedAt(MSG_MEMBER)).not.toBeNull();
    // A peer member is neither the sender nor an admin: the update matches no row and changes nothing.
    await db.exec(`UPDATE public.club_chat_messages SET deleted_at = NULL WHERE id = '${MSG_MEMBER}';`);
    await as(SENDER_B, `UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_MEMBER}';`);
    expect(await messageDeletedAt(MSG_MEMBER)).toBeNull();
    // A deleted message is absent from the normal member feed.
    await db.exec(`UPDATE public.club_chat_messages SET deleted_at = now() WHERE id = '${MSG_OTHER}';`);
    expect(await as(MEMBER, `SELECT id FROM public.club_chat_messages WHERE id = '${MSG_OTHER}';`)).toEqual([]);
  });

  it("reports: a member files only as themselves and cannot read the queue; an admin reads it", async () => {
    await as(MEMBER, `INSERT INTO public.club_chat_reports (message_id, reporter_id, reason) VALUES ('${MSG_OTHER}', '${MEMBER}', 'spam');`);
    await expect(as(MEMBER, `INSERT INTO public.club_chat_reports (message_id, reporter_id, reason) VALUES ('${MSG_OTHER}', '${OUTSIDER}', 'forged');`))
      .rejects.toThrow(/row-level security/);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_reports;")).toHaveLength(0);
    expect(await as(ADMIN, "SELECT id FROM public.club_chat_reports;")).toHaveLength(1);
  });

  it("moderation logs and mutes are admin-only writes: an admin records an action as themselves; a member can do neither", async () => {
    await as(ADMIN, `INSERT INTO public.club_chat_moderation_logs (club_id, actor_id, target_id, action, reason) VALUES ('${CLUB}', '${ADMIN}', '${SENDER_B}', 'mute_member', 'spam');`);
    await expect(as(ADMIN, `INSERT INTO public.club_chat_moderation_logs (club_id, actor_id, target_id, action, reason) VALUES ('${CLUB}', '${OWNER}', '${SENDER_B}', 'mute_member', 'forged');`))
      .rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, `INSERT INTO public.club_chat_moderation_logs (club_id, actor_id, target_id, action, reason) VALUES ('${CLUB}', '${MEMBER}', '${SENDER_B}', 'mute_member', 'self');`))
      .rejects.toThrow(/row-level security/);
    await expect(as(MEMBER, `INSERT INTO public.club_member_mutes (club_id, user_id, muted_until) VALUES ('${CLUB}', '${SENDER_B}', now() + interval '1 day');`))
      .rejects.toThrow(/row-level security/);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_moderation_logs;")).toHaveLength(0);
    expect(await as(ADMIN, "SELECT id FROM public.club_chat_moderation_logs;")).toHaveLength(1);
  });

  it("membership is re-checked per statement: a removed member loses read and write at once", async () => {
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_messages;")).toHaveLength(2);
    await db.exec(`DELETE FROM public.club_members WHERE club_id = '${CLUB}' AND user_id = '${MEMBER}';`);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_channels;")).toHaveLength(0);
    expect(await as(MEMBER, "SELECT id FROM public.club_chat_messages;")).toHaveLength(0);
    await expect(as(MEMBER, `INSERT INTO public.club_chat_messages (channel_id, sender_id, body) VALUES ('${CHANNEL}', '${MEMBER}', 'after removal');`))
      .rejects.toThrow(/row-level security/);
  });
});
