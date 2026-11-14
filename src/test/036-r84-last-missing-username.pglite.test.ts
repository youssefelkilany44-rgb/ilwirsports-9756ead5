import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const a109=readFileSync("supabase/migrations/20261114184500_spec036_a109_immutable_auto_username.sql","utf8");
const r83=readFileSync("supabase/migrations/20261114193000_spec036_a109_historic_username_aliases.sql","utf8");
const r84=readFileSync("supabase/migrations/20261114200500_spec036_r84_repair_last_missing_player_id.sql","utf8");
async function setup():Promise<PGlite> {
  const db=new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE TABLE public.profiles(id uuid PRIMARY KEY,display_name text,username text UNIQUE,avatar_url text);
    CREATE UNIQUE INDEX profiles_lower_username ON public.profiles(lower(username));
    CREATE TABLE public.user_roles(user_id uuid NOT NULL,role text NOT NULL,UNIQUE(user_id,role));
    CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
  `);
  await db.exec(a109);
  await db.exec(r83);
  return db;
}
const u1="00000000-0000-4000-8000-000000000101";
const u2="00000000-0000-4000-8000-000000000102";
describe("R84 historical NULL player handle",()=>{
  it("assigns original full name lowercase, preserving UUID and existing roles",async()=>{
    const db=await setup();
    try{
      await db.exec(`
        INSERT INTO auth.users VALUES ('${u1}','n@example.test','{"full_name":"Nadia"}');
        INSERT INTO public.profiles(id,display_name,username) VALUES ('${u1}','Nadia',NULL);
        INSERT INTO public.user_roles(user_id,role) VALUES ('${u1}','user');
      `);
      await db.exec(r84);
      const rows=await db.query<{id:string; username:string}>("SELECT id,username FROM public.profiles");
      expect(rows.rows).toEqual([{id:u1,username:"nadia"}]);
      const roles=await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.user_roles");
      expect(roles.rows[0].n).toBe(1);
      const aliases=await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.profile_username_aliases");
      expect(aliases.rows[0].n).toBe(0);
    }finally{await db.close()}
  });
  it("aborts with two ambiguous null profiles instead of guessing",async()=>{
    const db=await setup();
    try{
      await db.exec(`
        INSERT INTO auth.users VALUES ('${u1}','a@example.test','{"full_name":"Nadia"}'),
        ('${u2}','b@example.test','{"full_name":"Sara"}');
        INSERT INTO public.profiles(id,display_name,username) VALUES
        ('${u1}','Nadia',NULL),('${u2}','Sara',NULL);
      `);
      await expect(db.exec(r84)).rejects.toThrow(/null_username_ambiguous_count/);
      await db.exec("ROLLBACK");
      const rows=await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.profiles WHERE username IS NULL");
      expect(rows.rows[0].n).toBe(2);
    }finally{await db.close()}
  });
  it("aborts on candidate collision and prevents an unproven changed name",async()=>{
    const db=await setup();
    try{
      await db.exec(`
        INSERT INTO auth.users VALUES ('${u1}','n@example.test','{"full_name":"Nadia"}');
        INSERT INTO public.profiles(id,display_name,username) VALUES
          ('${u1}','Nadia',NULL),('${u2}','Other','nadia');
      `);
      await expect(db.exec(r84)).rejects.toThrow(/null_username_candidate_taken/);
      await db.exec("ROLLBACK");
      const still=await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.profiles WHERE username IS NULL");
      expect(still.rows[0].n).toBe(1);
      await db.exec("UPDATE public.profiles SET display_name='Changed name' WHERE id='"+u1+"'");
      await expect(db.exec(r84)).rejects.toThrow(/null_username_identity_not_verified/);
      await db.exec("ROLLBACK");
      const again=await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.profiles WHERE username IS NULL");
      expect(again.rows[0].n).toBe(1);
    }finally{await db.close()}
  });
});
