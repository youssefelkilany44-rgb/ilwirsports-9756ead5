import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
const tables = ["dm_reads", "session_chat_reads", "session_dm_reads"];
beforeAll(async () => {
  db = new PGlite();
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE SCHEMA auth; CREATE FUNCTION auth.uid() RETURNS text LANGUAGE sql AS $$ SELECT current_setting('test.uid',true) $$; GRANT USAGE ON SCHEMA auth TO authenticated;");
  for (const table of tables) {
    await db.exec(`CREATE TABLE ${table}(id text PRIMARY KEY,user_id text NOT NULL,last_read_at timestamptz); ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY; GRANT SELECT,INSERT,UPDATE ON ${table} TO authenticated; CREATE POLICY own_marker ON ${table} TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());`);
  }
  const sql = readFileSync("supabase/migrations/20260926140000_chat_read_cursors_monotonic.sql", "utf8");
  await db.exec(sql); await db.exec(sql);
}, 30_000);
afterAll(async () => { await db?.close(); });

describe("monotonic read marker migration", () => {
  it.each(tables)("%s preserves newer reads on delayed upsert, direct update and null", async (table) => {
    await db.exec("SELECT set_config('test.uid','a',false); SET ROLE authenticated;");
    try {
      for (const at of ["2026-09-26T10:00:00.000002Z", "2026-09-26T10:00:00.000001Z"]) {
        await db.exec(`INSERT INTO ${table} VALUES('thread','a','${at}') ON CONFLICT(id) DO UPDATE SET last_read_at=excluded.last_read_at;`);
      }
      await db.exec(`UPDATE ${table} SET last_read_at=NULL WHERE id='thread';`);
      expect((await db.query<{ cursor: string }>(`SELECT to_char(last_read_at AT TIME ZONE 'UTC','HH24:MI:SS.US') AS cursor FROM ${table}`)).rows[0].cursor).toBe("10:00:00.000002");
      await db.exec(`UPDATE ${table} SET last_read_at='2026-09-26T10:00:00.000003Z' WHERE id='thread';`);
      expect((await db.query<{ cursor: string }>(`SELECT to_char(last_read_at AT TIME ZONE 'UTC','HH24:MI:SS.US') AS cursor FROM ${table}`)).rows[0].cursor).toBe("10:00:00.000003");
    } finally { await db.exec("RESET ROLE"); }
  });
  it("does not widen ownership policies, anon access or expose a callable definer", async () => {
    await db.exec("SELECT set_config('test.uid','b',false); SET ROLE authenticated;");
    try {
      expect((await db.query("SELECT * FROM dm_reads")).rows).toEqual([]);
      await expect(db.exec("INSERT INTO dm_reads VALUES('foreign','a',now())")).rejects.toThrow(/row-level security/);
    } finally { await db.exec("RESET ROLE"); }
    await db.exec("SET ROLE anon");
    try { await expect(db.query("SELECT * FROM dm_reads")).rejects.toThrow(/permission denied/); }
    finally { await db.exec("RESET ROLE"); }
    expect((await db.query<{ definer: boolean; callable: boolean }>("SELECT prosecdef AS definer,has_function_privilege('authenticated',oid,'EXECUTE') AS callable FROM pg_proc WHERE proname='keep_chat_read_cursor_monotonic'")).rows).toEqual([{ definer: false, callable: false }]);
  });
});
