import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  sessionSlugify, uniqueSessionSlugFrom, validateSessionSlugStrict,
  slugify, SESSION_SLUG_MAX, SLUG_MAX,
} from "@/lib/slug";
const migration=readFileSync("supabase/migrations/20261114185000_spec036_a105_session_full_title_slug.sql","utf8");
const ownerId="ac41c1ef-5a9a-4524-9087-c55d52cefe61";
const title='☀️ SUNDAY "Fun in the Sun" 15th Nov, 11vs11 Social Football 💛 Sabr Lions 🆚 💚 Shukr Warriors';
const oldSlug="sunday-fun-in-the-sun-15th-nov-11vs11-social-foo";
describe("Spec036 A105 — full title session sharing",()=>{
  it("does not change store/club grammar, keeps title and tail and safe suffix",async()=>{
    const full=sessionSlugify(title);
    expect(full.length).toBeGreaterThan(SLUG_MAX);
    expect(full).toContain("shukr-warriors");
    expect(validateSessionSlugStrict(full).ok).toBe(true);
    expect(slugify(title).length).toBeLessThanOrEqual(48);
    expect(SESSION_SLUG_MAX).toBe(180);
    const taken=new Set([full]);
    const unique=await uniqueSessionSlugFrom(title,async x=>taken.has(x));
    expect(unique).toBe(full+"-2");
    expect(validateSessionSlugStrict(unique).ok).toBe(true);
  });
  it("keeps old /join and review links as aliases after widening target session slug",async()=>{
    const db=new PGlite();
    try{
      await db.exec(`
        CREATE SCHEMA auth;
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT NULL::uuid$$;
        CREATE TABLE public.sessions(id uuid PRIMARY KEY, title text NOT NULL, slug text,
          slug_updated_at timestamptz);
        ALTER TABLE public.sessions ADD CONSTRAINT sessions_slug_format_chk
          CHECK(slug IS NULL OR slug ~ '^[a-z0-9]([a-z0-9-]{1,46})[a-z0-9]$');
        CREATE TABLE public.session_slug_aliases(
          slug text PRIMARY KEY, session_id uuid REFERENCES public.sessions(id),
          retired_by uuid, retired_at timestamptz DEFAULT now());
        CREATE FUNCTION public.archive_session_slug() RETURNS trigger LANGUAGE plpgsql
        AS $$BEGIN IF NEW.slug IS DISTINCT FROM OLD.slug THEN
           INSERT INTO public.session_slug_aliases(slug,session_id,retired_by)
           VALUES(OLD.slug, NEW.id, auth.uid());
           END IF;
           RETURN NULL;
        END$$;
        CREATE TRIGGER sessions_slug_archive AFTER UPDATE OF slug ON public.sessions
          FOR EACH ROW EXECUTE FUNCTION public.archive_session_slug();
      `);
      await db.query("INSERT INTO public.sessions(id,title,slug) VALUES ($1,$2,$3)",[ownerId,title,oldSlug]);
      await db.exec(migration);
      const a=await db.query<{slug:string}>("SELECT slug FROM public.sessions WHERE id=$1",[ownerId]);
      expect(a.rows[0].slug).toBe(sessionSlugify(title));
      const old=await db.query<{session_id:string}>("SELECT session_id FROM public.session_slug_aliases WHERE slug=$1",[oldSlug]);
      expect(old.rows[0].session_id).toBe(ownerId);
      await db.exec(migration); // idempotent, no second archive
      const repeat=await db.query<{n:number}>("SELECT count(*)::int AS n FROM public.session_slug_aliases");
      expect(repeat.rows[0].n).toBe(1);
    }finally{await db.close();}
  });
});