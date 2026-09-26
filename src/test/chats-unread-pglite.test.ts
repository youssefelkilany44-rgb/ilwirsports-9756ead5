import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import type { ChatUnreadSnapshot } from "@/lib/chats-unread-snapshot";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
let db: PGlite;
async function snapshot(user: number | null, role = "authenticated") {
  await db.exec(`SELECT set_config('test.uid','${user === null ? "" : id(user)}',false); SET ROLE ${role};`);
  try { return (await db.query<{ snapshot: ChatUnreadSnapshot }>("SELECT public.get_my_chat_unreads() AS snapshot")).rows[0].snapshot; }
  finally { await db.exec("RESET ROLE"); }
}
const count = (s: ChatUnreadSnapshot, kind: string, key: string) => s.rows.find((r) => r.kind === kind && r.key === key)?.unread_count;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE dm_threads(id uuid PRIMARY KEY,user_a uuid,user_b uuid);
    CREATE TABLE dm_messages(id uuid DEFAULT gen_random_uuid(),thread_id uuid,sender_id uuid,created_at timestamptz,deleted_at timestamptz);
    CREATE TABLE dm_reads(thread_id uuid,user_id uuid,last_read_at timestamptz,PRIMARY KEY(thread_id,user_id));
    CREATE TABLE sessions(id uuid PRIMARY KEY,host_id uuid,status text,chat_status text,start_at timestamptz,end_at timestamptz);
    CREATE TABLE session_participants(session_id uuid,user_id uuid,status text);
    CREATE TABLE session_chat_messages(id uuid DEFAULT gen_random_uuid(),session_id uuid,user_id uuid,kind text,created_at timestamptz,deleted_at timestamptz);
    CREATE TABLE session_chat_reads(session_id uuid,user_id uuid,last_read_at timestamptz,PRIMARY KEY(session_id,user_id));
    CREATE TABLE session_dm_messages(id uuid DEFAULT gen_random_uuid(),session_id uuid,participant_user_id uuid,sender_id uuid,created_at timestamptz,hidden_at timestamptz);
    CREATE TABLE session_dm_reads(session_id uuid,reader_user_id uuid,peer_user_id uuid,last_read_at timestamptz,PRIMARY KEY(session_id,reader_user_id,peer_user_id));
    CREATE TABLE friendships(id uuid DEFAULT gen_random_uuid(),requester_id uuid,addressee_id uuid,status text);
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
    -- Representative message RLS plus deliberately broad table grants test that
    -- the invoker preserves RLS AND every branch independently scopes the actor.
    ALTER TABLE dm_messages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY message_members ON dm_messages FOR SELECT TO authenticated USING (
      auth.uid()='${id(99)}' OR EXISTS(SELECT 1 FROM dm_threads t WHERE t.id=thread_id AND auth.uid() IN(t.user_a,t.user_b))
    );
    INSERT INTO dm_threads VALUES('${id(10)}','${id(1)}','${id(2)}'),('${id(11)}','${id(3)}','${id(4)}');
    INSERT INTO dm_messages(thread_id,sender_id,created_at,deleted_at) VALUES
      ('${id(10)}','${id(2)}','2026-01-01',NULL),
      ('${id(10)}','${id(1)}','2026-01-02',NULL),
      ('${id(10)}','${id(2)}','2026-01-03',NULL),
      ('${id(10)}','${id(2)}','2026-01-04','2026-01-05'),
      ('${id(11)}','${id(3)}','2026-01-03',NULL);
    INSERT INTO sessions VALUES('${id(20)}','${id(2)}','scheduled',NULL,'2026-09-26 08:00Z','2026-09-26 10:00Z');
    INSERT INTO session_participants VALUES('${id(20)}','${id(1)}','joined'),('${id(20)}','${id(3)}','kicked');
    INSERT INTO session_chat_messages(session_id,user_id,kind,created_at) VALUES
      ('${id(20)}','${id(2)}','text','2026-01-01'),
      ('${id(20)}','${id(1)}','text','2026-01-02'),
      ('${id(20)}','${id(2)}','text','2026-01-03'),
      ('${id(20)}','${id(2)}','system','2026-01-04');
    INSERT INTO session_dm_messages(session_id,participant_user_id,sender_id,created_at)
      SELECT '${id(20)}','${id(1)}','${id(2)}','2026-01-03'::timestamptz FROM generate_series(1,401);
    INSERT INTO session_dm_messages(session_id,participant_user_id,sender_id,created_at) VALUES
      ('${id(20)}','${id(1)}','${id(1)}','2026-01-04'),
      ('${id(20)}','${id(3)}','${id(3)}','2026-01-03');
    INSERT INTO friendships(requester_id,addressee_id,status) VALUES
      ('${id(2)}','${id(1)}','pending'),('${id(1)}','${id(2)}','pending'),('${id(3)}','${id(1)}','accepted');
  `);
  const sql = readFileSync("supabase/migrations/20260926130000_chat_unread_snapshot.sql","utf8");
  await db.exec(sql);
  await db.exec(sql);
  await db.exec(readFileSync("supabase/migrations/20260926140000_chat_read_cursors_monotonic.sql", "utf8"));
}, 30_000);
afterAll(async () => { await db?.close(); });

describe("chat unread migration", () => {
  it("denies anon and missing identity; uses invoker security", async () => {
    await expect(snapshot(null,"anon")).rejects.toThrow(/permission denied/);
    await expect(snapshot(null)).rejects.toThrow(/Authentication required/);
    expect((await db.query<{prosecdef:boolean}>("SELECT prosecdef FROM pg_proc WHERE proname='get_my_chat_unreads'")).rows[0].prosecdef).toBe(false);
  });
  it("counts incoming nondeleted messages after the latest own message and includes private DMs beyond400", async () => {
    const result = await snapshot(1);
    expect(count(result,"direct",id(10))).toBe(1);
    expect(count(result,"direct",id(11))).toBeUndefined();
    expect(count(result,"session",id(20))).toBe(1);
    expect(count(result,"session_dm",`${id(20)}:${id(1)}`)).toBe(401);
    expect(count(result,"request","pending")).toBe(1);
    expect(result.rows.find((r)=>r.kind==="session")?.lifecycle?.end_at).toBeTruthy();
  });
  it("does not populate an admin inbox from broader RLS; kicked membership has no group unread", async () => {
    expect((await snapshot(99)).rows).toEqual([{kind:"request",key:"pending",unread_count:0,lifecycle:null}]);
    expect(count(await snapshot(3),"session",id(20))).toBeUndefined();
    expect(count(await snapshot(2),"session_dm",`${id(20)}:${id(3)}`)).toBe(1);
  });
  it("uses only the actor/peer read marker and recounts hidden messages", async () => {
    await db.exec(`INSERT INTO session_dm_reads VALUES('${id(20)}','${id(2)}','${id(1)}','2027-01-01');`);
    expect(count(await snapshot(1),"session_dm",`${id(20)}:${id(1)}`)).toBe(401);
    await db.exec(`UPDATE session_dm_messages SET hidden_at=now() WHERE id=(SELECT id FROM session_dm_messages WHERE sender_id='${id(2)}' LIMIT 1);`);
    expect(count(await snapshot(1),"session_dm",`${id(20)}:${id(1)}`)).toBe(400);
    await db.exec(`INSERT INTO session_dm_reads VALUES('${id(20)}','${id(1)}','${id(2)}','2026-01-03');`);
    expect(count(await snapshot(1),"session_dm",`${id(20)}:${id(1)}`)).toBe(0);
  });
  it("keeps a new arrival unread after a visible cursor and a delayed older tab write", async () => {
    await db.exec(`
      INSERT INTO dm_threads VALUES('${id(70)}','${id(1)}','${id(2)}');
      INSERT INTO dm_messages(thread_id,sender_id,created_at) VALUES
        ('${id(70)}','${id(2)}','2026-09-26T10:00:00.000001Z'),
        ('${id(70)}','${id(2)}','2026-09-26T10:00:00.000002Z');
      INSERT INTO dm_reads VALUES('${id(70)}','${id(1)}','2026-09-26T10:00:00.000001Z');
      UPDATE dm_reads SET last_read_at='2026-09-26T09:59:59Z' WHERE thread_id='${id(70)}';
    `);
    expect(count(await snapshot(1),"direct",id(70))).toBe(1);
  });
  it("does not bypass a tightened message policy or table privilege failure", async () => {
    await db.exec("DROP POLICY message_members ON dm_messages");
    expect(count(await snapshot(1),"direct",id(10))).toBe(0);
    await db.exec("REVOKE SELECT ON dm_messages FROM authenticated");
    await expect(snapshot(1)).rejects.toThrow(/permission denied/);
  });
});
