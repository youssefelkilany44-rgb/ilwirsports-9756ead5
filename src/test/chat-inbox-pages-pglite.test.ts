import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
let db: PGlite;
type Page = { actor_id: string; rows: any[]; next: string | null };
async function page(user = 1, after: string | null = null, limit = 100, role = "authenticated") {
  await db.exec(`SELECT set_config('test.uid','${user ? id(user) : ""}',false); SET ROLE ${role};`);
  try { return (await db.query<{ value: Page }>("SELECT get_my_chat_inbox_page($1,$2) AS value", [after, limit])).rows[0].value; }
  finally { await db.exec("RESET ROLE").catch(() => {}); } // Preserve the original error if a test transaction aborted.
}
async function all(user = 1) {
  const rows: any[] = []; let cursor: string | null = null;
  do { const next = await page(user, cursor); rows.push(...next.rows); cursor = next.next; } while (cursor);
  return rows;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE TABLE profiles(id uuid PRIMARY KEY,display_name text,username text,avatar_url text,display_tier text,is_verified boolean);
    CREATE TABLE user_presence(user_id uuid PRIMARY KEY,last_seen_at timestamptz);
    CREATE TABLE dm_threads(id uuid PRIMARY KEY,user_a uuid,user_b uuid,last_message_at timestamptz);
    CREATE TABLE dm_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),thread_id uuid,sender_id uuid,body text,kind text,created_at timestamptz,deleted_at timestamptz);
    CREATE TABLE sessions(id uuid PRIMARY KEY,title text,host_id uuid,start_at timestamptz,end_at timestamptz,venue_name text,status text,chat_status text,chat_read_only boolean,chat_locked_at timestamptz);
    CREATE TABLE session_participants(session_id uuid,user_id uuid,status text);
    CREATE TABLE session_dm_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),session_id uuid,participant_user_id uuid,sender_id uuid,body text,media_url text,hidden_at timestamptz,created_at timestamptz);
    CREATE TABLE clubs(id uuid PRIMARY KEY,name text,logo_url text,listing_kind text);
    CREATE TABLE club_members(club_id uuid,user_id uuid,role text);
    CREATE TABLE club_chat_channels(id uuid PRIMARY KEY,club_id uuid);
    CREATE TABLE club_chat_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),channel_id uuid,sender_id uuid,body text,created_at timestamptz,deleted_at timestamptz);
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
    INSERT INTO profiles VALUES('${id(2)}','Peer','peer',NULL,'free',false);
    INSERT INTO dm_threads SELECT ('00000000-0000-4000-8000-'||lpad((1000+n)::text,12,'0'))::uuid,'${id(1)}','${id(2)}','2026-09-26' FROM generate_series(1,103) n;
    INSERT INTO dm_threads VALUES('${id(1999)}','${id(3)}','${id(4)}','2026-09-26');
    INSERT INTO dm_messages(thread_id,sender_id,body,kind,created_at)
      SELECT '${id(1001)}','${id(2)}','busy','text','2026-09-26'::timestamptz+n*interval '1 second' FROM generate_series(1,450) n;
    INSERT INTO dm_messages(thread_id,sender_id,body,kind,created_at) VALUES
      ('${id(1103)}','${id(2)}','quiet preview','text','2026-01-01'),
      ('${id(1002)}','${id(2)}',repeat('x',500),'text','2026-01-01');
    INSERT INTO sessions(id,title,host_id,start_at,status) SELECT ('00000000-0000-4000-8000-'||lpad((2000+n)::text,12,'0'))::uuid,'hosted','${id(1)}','2026-09-27','scheduled' FROM generate_series(1,45) n;
    INSERT INTO sessions(id,title,host_id,start_at,status) SELECT ('00000000-0000-4000-8000-'||lpad((3000+n)::text,12,'0'))::uuid,'joined','${id(2)}','2026-09-27','scheduled' FROM generate_series(1,65) n;
    INSERT INTO session_participants SELECT id,'${id(1)}','joined' FROM sessions;
    INSERT INTO sessions(id,title,host_id,status) VALUES('${id(20)}','busy private','${id(2)}','scheduled'),('${id(21)}','quiet private','${id(2)}','completed'),('${id(22)}','denied private','${id(2)}','scheduled');
    INSERT INTO session_dm_messages(session_id,participant_user_id,sender_id,body,created_at)
      SELECT '${id(20)}','${id(1)}','${id(2)}','busy private','2026-09-26'::timestamptz+n*interval '1 second' FROM generate_series(1,450) n;
    INSERT INTO session_dm_messages(session_id,participant_user_id,sender_id,body,created_at) VALUES
      ('${id(21)}','${id(1)}','${id(2)}','quiet private','2026-01-01'),
      ('${id(22)}','${id(1)}','${id(2)}','must not leak','2026-01-01'),
      ('${id(20)}','${id(3)}','${id(3)}','foreign private','2026-01-01');
    ALTER TABLE session_dm_messages ENABLE ROW LEVEL SECURITY;
    CREATE POLICY private_visible ON session_dm_messages FOR SELECT TO authenticated USING(session_id<>'${id(22)}');
    INSERT INTO clubs VALUES('${id(40)}','Community',NULL,'community'),('${id(41)}','Seeded hub',NULL,'directory'),('${id(42)}','Joined hub',NULL,'directory');
    INSERT INTO club_members VALUES('${id(40)}','${id(1)}','member'),('${id(41)}','${id(1)}','owner'),('${id(42)}','${id(1)}','member');
    INSERT INTO club_chat_channels VALUES('${id(50)}','${id(40)}'),('${id(51)}','${id(42)}');
    INSERT INTO club_chat_messages(channel_id,sender_id,body,created_at) SELECT '${id(50)}','${id(2)}','busy club','2026-09-26'::timestamptz+n*interval '1 second' FROM generate_series(1,450) n;
    INSERT INTO club_chat_messages(channel_id,sender_id,body,created_at) VALUES('${id(51)}','${id(2)}','quiet club','2026-01-01');
  `);
  const sql = readFileSync("supabase/migrations/20260926150000_chat_inbox_pages.sql", "utf8");
  await db.exec(sql); await db.exec(sql);
}, 30_000);
afterAll(async () => { await db?.close(); });
describe("bounded actor-owned inbox pages", () => {
  it.each([
    ["joined", true], ["attended", true], ["waitlist", false],
    ["left", false], ["kicked", false], [null, false],
  ])("session group eligibility for status=%s is %s", async (status, visible) => {
    await db.exec("BEGIN");
    try {
      await db.query("UPDATE session_participants SET status=$1 WHERE session_id=$2 AND user_id=$3", [status, id(3001), id(1)]);
      expect((await all()).some(row => row.key === `session:${id(3001)}`)).toBe(visible);
    } finally { await db.exec("ROLLBACK"); }
  });

  it("retains a host's own group independently of their participant status", async () => {
    await db.exec("BEGIN");
    try {
      await db.query("UPDATE session_participants SET status='left' WHERE session_id=$1 AND user_id=$2", [id(2001), id(1)]);
      expect((await all()).some(row => row.key === `session:${id(2001)}`)).toBe(true);
    } finally { await db.exec("ROLLBACK"); }
  });

  it("denies anon/null identity and invalid bounds", async () => {
    await expect(page(0,null,100,"anon")).rejects.toThrow(/permission denied/);
    await expect(page(0)).rejects.toThrow(/Authentication required/);
    await expect(page(1,null,101)).rejects.toThrow(/Invalid inbox page/);
  });
  it("enumerates every owned thread beyond the old40/60/80/400 caps without duplicates", async () => {
    const rows = await all();
    expect(rows.filter((r)=>r.kind==="direct")).toHaveLength(103);
    expect(rows.filter((r)=>r.kind==="session")).toHaveLength(110);
    expect(rows.filter((r)=>r.kind==="session_dm")).toHaveLength(2);
    expect(rows.filter((r)=>r.kind==="club")).toHaveLength(2);
    expect(new Set(rows.map((r)=>r.key)).size).toBe(rows.length);
    expect((await page()).rows).toHaveLength(100);
  });
  it("returns a quiet conversation's exact latest preview despite450 messages elsewhere", async () => {
    const rows = await all();
    expect(rows.find((r)=>r.key===`direct:${id(1103)}`).last.body).toBe("quiet preview");
    expect(rows.find((r)=>r.key===`session_dm:${id(21)}:${id(1)}`).last.body).toBe("quiet private");
    expect(rows.find((r)=>r.key===`club:${id(42)}`).last.body).toBe("quiet club");
    expect(rows.find((r)=>r.key===`direct:${id(1002)}`).last.body).toHaveLength(240);
  });
  it("retains invoker RLS plus explicit inbox ownership even with broad admin grants", async () => {
    const rows = await all();
    expect(rows.some((r)=>r.ref_id===id(1999)||r.ref_id===id(22)||r.participant_id===id(3)||r.ref_id===id(41))).toBe(false);
    expect(await all(99)).toEqual([]);
    expect((await db.query<{prosecdef:boolean}>("SELECT prosecdef FROM pg_proc WHERE proname='get_my_chat_inbox_page'")).rows[0].prosecdef).toBe(false);
  });
  it("keeps identity page boundaries stable when activity timestamps change", async () => {
    const first = await page(1,null,10);
    const second = await page(1,first.next,10);
    await db.exec("UPDATE dm_threads SET last_message_at=now()");
    expect((await page(1,first.next,10)).rows.map((r)=>r.key)).toEqual(second.rows.map((r)=>r.key));
  });
  it("does not expose deleted or hidden bodies; does not discard the thread", async () => {
    await db.exec(`UPDATE dm_messages SET deleted_at=now() WHERE thread_id='${id(1103)}'; UPDATE session_dm_messages SET hidden_at=now() WHERE session_id='${id(21)}';`);
    const rows = await all();
    for (const key of [`direct:${id(1103)}`,`session_dm:${id(21)}:${id(1)}`]) {
      expect(rows.find((r)=>r.key===key).last).toMatchObject({deleted:true,body:null});
    }
  });
  it("treats NULL club classification as directory: excludes seeded owner, retains member", async () => {
    await db.exec(`BEGIN;
      INSERT INTO clubs VALUES('${id(43)}','Legacy owner',NULL,NULL),('${id(44)}','Legacy member',NULL,NULL);
      INSERT INTO club_members VALUES('${id(43)}','${id(1)}','owner'),('${id(44)}','${id(1)}','member');`);
    try {
      const rows = await all();
      expect(rows.some((r)=>r.ref_id===id(43))).toBe(false);
      expect(rows.some((r)=>r.ref_id===id(44))).toBe(true);
    } finally { await db.exec("ROLLBACK"); }
  });
  it("respects the actual club SELECT policies for disabled channels, blocks and deletion", async () => {
    const original = readFileSync("supabase/migrations/20260904120000_club_chat_schema.sql", "utf8");
    const policy = (start: string, end: string) => {
      const a = original.indexOf(`CREATE POLICY "${start}"`);
      const b = original.indexOf(`CREATE POLICY "${end}"`, a + 1);
      expect(a).toBeGreaterThan(-1); expect(b).toBeGreaterThan(a);
      return original.slice(a,b);
    };
    await db.exec(`BEGIN;
      ALTER TABLE club_chat_channels ADD COLUMN enabled boolean NOT NULL DEFAULT true;
      CREATE TABLE user_blocks(blocker_id uuid,blocked_id uuid);
      GRANT SELECT ON user_blocks TO authenticated;
      CREATE FUNCTION is_club_member(c uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.club_members WHERE club_id=c AND user_id=u AND role IN ('owner','admin','member')) $$;
      CREATE FUNCTION is_club_admin(c uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT EXISTS(SELECT 1 FROM public.club_members WHERE club_id=c AND user_id=u AND role IN ('owner','admin')) $$;
      ALTER TABLE club_chat_channels ENABLE ROW LEVEL SECURITY;
      ALTER TABLE club_chat_messages ENABLE ROW LEVEL SECURITY;
      ${policy("club_chat_channels_select","club_chat_channels_admin_modify")}
      ${policy("club_chat_messages_select","club_chat_messages_insert")}
      INSERT INTO user_blocks VALUES('${id(1)}','${id(3)}');
      INSERT INTO club_chat_messages(channel_id,sender_id,body,created_at,deleted_at) VALUES
        ('${id(51)}','${id(3)}','blocked body','2026-09-27',NULL),
        ('${id(51)}','${id(2)}','deleted body','2026-09-28',now());`);
    try {
      const preview = async () => (await all()).find((r)=>r.ref_id===id(42)).last;
      expect((await preview()).body).toBe("quiet club");
      await db.exec(`UPDATE club_chat_channels SET enabled=false WHERE id='${id(51)}'`);
      expect(await preview()).toBeNull();
      await db.exec(`UPDATE club_members SET role='admin' WHERE club_id='${id(42)}' AND user_id='${id(1)}'`);
      expect((await preview()).body).toBe("quiet club");
    } finally { await db.exec("ROLLBACK"); }
  });
});
