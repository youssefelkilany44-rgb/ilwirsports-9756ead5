import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const a109 = readFileSync("supabase/migrations/20261114184500_spec036_a109_immutable_auto_username.sql","utf8");
const r83 = readFileSync("supabase/migrations/20261114193000_spec036_a109_historic_username_aliases.sql","utf8");
async function setup():Promise<PGlite> {
 const db=new PGlite();
 await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE TABLE public.profiles(
    id uuid PRIMARY KEY,display_name text,username text UNIQUE,avatar_url text
  );
  CREATE UNIQUE INDEX profiles_lower_username ON public.profiles(lower(username));
  CREATE TABLE public.user_roles(user_id uuid NOT NULL,role text NOT NULL,UNIQUE(user_id,role));
  CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
  GRANT USAGE ON SCHEMA public TO anon,authenticated;
  GRANT SELECT ON public.profiles TO anon,authenticated;
  GRANT UPDATE(username,display_name) ON public.profiles TO authenticated;
 `);
 await db.exec(a109);
 return db;
}
describe("Spec036 R83 / A109 — legacy handle correction with persistent aliases",()=>{
 it("repairs only deterministic missing initials and preserves old /u links",async()=>{
  const db=await setup();
  try{
   await db.exec(`
    INSERT INTO auth.users VALUES
     ('00000000-0000-4000-8000-000000000001','z@example.test','{"full_name":"Zayan"}'),
     ('00000000-0000-4000-8000-000000000002','a@example.test','{"full_name":"Ahmed"}'),
     ('00000000-0000-4000-8000-000000000003','m@example.test','{"full_name":"Maya","username":"maya"}');
    INSERT INTO public.profiles(id,display_name,username) VALUES
     ('00000000-0000-4000-8000-000000000001','Zayan','ayan'),
     ('00000000-0000-4000-8000-000000000002','Ahmed','hmed'),
     ('00000000-0000-4000-8000-000000000003','Maya','maya');
   `);
   await db.exec(r83);
   const rows=await db.query<{username:string}>("SELECT username FROM public.profiles ORDER BY id");
   expect(rows.rows.map(x=>x.username)).toEqual(["zayan","ahmed","maya"]);
   const alias=await db.query<{alias_username:string,user_id:string}>(
     "SELECT alias_username,user_id FROM public.profile_username_aliases ORDER BY alias_username",
   );
   expect(alias.rows.map(x=>x.alias_username)).toEqual(["ayan","hmed"]);
   await db.exec("SET ROLE anon");
   expect((await db.query<{allowed:boolean}>(
     "SELECT has_table_privilege('anon','public.profile_username_aliases','SELECT') AS allowed"
   )).rows[0].allowed).toBe(false);
   expect((await db.query<{allowed:boolean}>(
     "SELECT has_function_privilege('anon','public.resolve_profile_username_alias(text)','EXECUTE') AS allowed"
   )).rows[0].allowed).toBe(true);
   const retired=await db.query<{user_id:string|null}>(
     "SELECT public.resolve_profile_username_alias('ayan') AS user_id"
   );
   expect(retired.rows[0].user_id).toBe("00000000-0000-4000-8000-000000000001");
   const unknown=await db.query<{user_id:string|null}>(
     "SELECT public.resolve_profile_username_alias('unknown-name') AS user_id"
   );
   expect(unknown.rows[0].user_id).toBeNull();
   await db.exec("RESET ROLE");
   await expect(db.exec(`INSERT INTO public.profiles(id,display_name,username)
     VALUES('00000000-0000-4000-8000-000000000004','Hijack','ayan')`))
      .rejects.toThrow(/username_reserved_alias/i);
   await db.exec(r83);
   const repeat=await db.query<{n:number}>("SELECT count(*)::int AS n FROM public.profile_username_aliases");
   expect(repeat.rows[0].n).toBe(2);
   const uuid=await db.query<{id:string}>("SELECT id FROM public.profiles WHERE username='zayan'");
   expect(uuid.rows[0].id).toBe("00000000-0000-4000-8000-000000000001");
  }finally{await db.close()}
 });
 it("blocks the entire migration rather than silently repoint a conflicting handle",async()=>{
  const db=await setup();
  try{
   await db.exec(`
    INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000001','z@example.test','{"full_name":"Zayan"}');
    INSERT INTO public.profiles(id,display_name,username) VALUES
    ('00000000-0000-4000-8000-000000000001','Zayan','ayan'),
    ('00000000-0000-4000-8000-000000000002','Other person','zayan');
   `);
   await expect(db.exec(r83)).rejects.toThrow(/historic_handle_collision_detected/);
   await db.exec("ROLLBACK");
   const row=await db.query<{username:string}>("SELECT username FROM public.profiles WHERE id='00000000-0000-4000-8000-000000000001'");
   expect(row.rows[0].username).toBe("ayan");
   const table=await db.query<{exists:string|null}>("SELECT to_regclass('public.profile_username_aliases')::text AS exists");
   expect(table.rows[0].exists).toBeNull();
  }finally{await db.close()}
 });
});
