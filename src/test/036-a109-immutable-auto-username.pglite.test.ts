import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { suggestedAutomaticUsername } from "@/lib/auto-username";

const sql = readFileSync("supabase/migrations/20261114184500_spec036_a109_immutable_auto_username.sql", "utf8");

describe("Spec036 A109 — immutable automatic username", () => {
  it("retains first uppercase initial, resolves same-name collisions and rejects self edits", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE ROLE anon; CREATE ROLE authenticated;
        CREATE SCHEMA auth;
        CREATE TABLE public.profiles(
          id uuid PRIMARY KEY, display_name text,
          username text UNIQUE, avatar_url text
        );
        CREATE UNIQUE INDEX profiles_username_lower_uidx ON public.profiles (lower(username)) WHERE username IS NOT NULL;
        CREATE TABLE public.user_roles(user_id uuid NOT NULL, role text NOT NULL, UNIQUE(user_id,role));
        CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
        INSERT INTO public.profiles VALUES
          ('00000000-0000-4000-8000-000000000001','Older user','ayan',null);
      `);
      await db.exec(sql);
      await db.exec(`
        CREATE TRIGGER user_creation_profile AFTER INSERT ON auth.users
        FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
      `);
      await db.exec(`
        INSERT INTO auth.users VALUES
          ('00000000-0000-4000-8000-000000000002','a@example.test','{"display_name":"Zayan","username":"incorrect"}'),
          ('00000000-0000-4000-8000-000000000003','b@example.test','{"display_name":"Zayan"}'),
          ('00000000-0000-4000-8000-000000000004','c@example.test','{"display_name":"Ahmed"}');
      `);
      const rows = await db.query<{id:string; username:string}>("SELECT id,username FROM public.profiles ORDER BY id");
      expect(rows.rows.map(r=>r.username)).toEqual(["ayan","zayan","zayan_1","ahmed"]);
      const roles = await db.query<{n:number}>("SELECT count(*)::integer AS n FROM public.user_roles");
      expect(roles.rows[0].n).toBe(3);
      await db.exec("GRANT USAGE ON SCHEMA public TO authenticated; GRANT SELECT, UPDATE(username,display_name) ON public.profiles TO authenticated");
      await db.exec("SET ROLE authenticated");
      await expect(db.exec("UPDATE public.profiles SET username='stolen' WHERE username='zayan'"))
        .rejects.toThrow(/username_immutable/i);
      await db.exec("UPDATE public.profiles SET display_name='New display' WHERE username='zayan'");
      await db.exec("RESET ROLE");
      const after = await db.query<{username:string}>("SELECT username FROM public.profiles WHERE id='00000000-0000-4000-8000-000000000002'");
      expect(after.rows[0].username).toBe("zayan");
    } finally { await db.close(); }
  });

  it("suggests lowercase handles before stripping non-ASCII and keeps the first letter", () => {
    expect(suggestedAutomaticUsername("Zayan")).toBe("zayan");
    expect(suggestedAutomaticUsername("Ahmed")).toBe("ahmed");
    expect(suggestedAutomaticUsername("Jo")).toBe("jo0");
    expect(suggestedAutomaticUsername("  Óscar   Perez ")).toBe("oscar_perez");
  });
});
