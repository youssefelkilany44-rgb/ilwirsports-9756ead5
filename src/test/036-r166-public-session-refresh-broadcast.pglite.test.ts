import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const sql = readFileSync(
  resolve(
    process.cwd(),
    "supabase/migrations/20261115210500_spec036_r166_public_session_refresh_broadcast.sql",
  ),
  "utf8",
);

const PUBLIC = "11111111-1111-4111-8111-111111111111";
const PRIVATE = "22222222-2222-4222-8222-222222222222";
const PUBLIC_ALBUM = "33333333-3333-4333-8333-333333333333";
const PRIVATE_ALBUM = "44444444-4444-4444-8444-444444444444";
const REVIEW = "55555555-5555-4555-8555-555555555555";
const PRIVATE_REVIEW = "66666666-6666-4666-8666-666666666666";
const ITEM = "77777777-7777-4777-8777-777777777777";

let db: PGlite;
const sent = async () =>
  (
    await db.query<{
      topic: string;
      event: string;
      payload: { version: number };
      private: boolean;
    }>("SELECT topic,event,payload,private FROM realtime.sent ORDER BY id")
  ).rows;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA realtime;
    CREATE TABLE realtime.sent(
      id bigserial PRIMARY KEY, topic text NOT NULL, event text NOT NULL,
      payload jsonb NOT NULL, private boolean NOT NULL
    );
    CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean)
      RETURNS void LANGUAGE plpgsql AS $stub$
      BEGIN INSERT INTO realtime.sent(topic,event,payload,private)
        VALUES(topic,event,payload,private); END; $stub$;
    CREATE TABLE public.sessions(id uuid PRIMARY KEY, visibility text NOT NULL);
    CREATE TABLE public.session_reviews(id uuid PRIMARY KEY, session_id uuid NOT NULL,
      status text NOT NULL, consent_public boolean NOT NULL, review_text text,
      guest_email_hash text, stars integer);
    CREATE TABLE public.gallery_albums(id uuid PRIMARY KEY, session_id uuid,
      visibility text NOT NULL, is_public boolean NOT NULL,
      hidden_at timestamptz, archived_at timestamptz, deleted_at timestamptz);
    CREATE TABLE public.gallery_items(id uuid PRIMARY KEY, album_id uuid NOT NULL,
      storage_path text, is_video boolean);
    INSERT INTO public.sessions VALUES
      ('11111111-1111-4111-8111-111111111111','public'),
      ('22222222-2222-4222-8222-222222222222','private');
  `);
  await db.exec(sql);
});
afterEach(async () => {
  await db.close();
});

describe("Spec036 R166 — sanitized public-session Realtime notification trigger", () => {
  it("does not replicate raw session_reviews or weaken permissions", () => {
    expect(sql).not.toMatch(/ALTER\s+PUBLICATION\s+supabase_realtime/i);
    expect(sql).not.toMatch(/GRANT\s+SELECT\s+ON\s+public\.session_reviews/i);
    expect(sql).toContain("pg_catalog.jsonb_build_object('version', 1)");
    expect(sql).toContain("'refresh'");
    expect(sql).toContain("false");
    expect(sql).toContain("REVOKE ALL");
  });

  it("does not announce pending reviews; announces approved visibility and rescission without leaking content", async () => {
    await db.query(
      `INSERT INTO public.session_reviews
      (id,session_id,status,consent_public,review_text,guest_email_hash,stars)
      VALUES ($1,$2,'pending',true,'private review text','secret_hash',5)`,
      [REVIEW, PUBLIC],
    );
    expect(await sent()).toHaveLength(0);
    await db.query("UPDATE public.session_reviews SET status='visible' WHERE id=$1", [REVIEW]);
    expect(await sent()).toEqual([
      {
        topic: "ilwir-public-session:" + PUBLIC,
        event: "refresh",
        payload: { version: 1 },
        private: false,
      },
    ]);
    await db.query("UPDATE public.session_reviews SET review_text='new secret text' WHERE id=$1", [
      REVIEW,
    ]);
    await db.query("UPDATE public.session_reviews SET consent_public=false WHERE id=$1", [REVIEW]);
    expect(await sent()).toHaveLength(3);
    for (const r of await sent())
      expect(JSON.stringify(r)).not.toMatch(/secret|5 stars|review text/i);
  });

  it("never broadcasts anything for a private session, even when a review is visible", async () => {
    await db.query(
      `INSERT INTO public.session_reviews
      (id,session_id,status,consent_public,review_text,stars)
      VALUES ($1,$2,'visible',true,'private match',5)`,
      [PRIVATE_REVIEW, PRIVATE],
    );
    expect(await sent()).toHaveLength(0);
  });

  it("announces only public live album changes and never exposes media locations", async () => {
    await db.query(
      `INSERT INTO public.gallery_albums (id,session_id,visibility,is_public)
      VALUES ($1,$2,'private',false)`,
      [PRIVATE_ALBUM, PUBLIC],
    );
    expect(await sent()).toHaveLength(0);
    await db.query(
      `INSERT INTO public.gallery_albums (id,session_id,visibility,is_public)
      VALUES ($1,$2,'public',true)`,
      [PUBLIC_ALBUM, PUBLIC],
    );
    expect(await sent()).toHaveLength(1);
    await db.query(
      `INSERT INTO public.gallery_items (id,album_id,storage_path,is_video)
      VALUES ($1,$2,'secret-user/private-media/video.mov',true)`,
      [ITEM, PUBLIC_ALBUM],
    );
    expect(await sent()).toHaveLength(2);
    await db.query(
      "UPDATE public.gallery_albums SET visibility='private',is_public=false WHERE id=$1",
      [PUBLIC_ALBUM],
    );
    expect(await sent()).toHaveLength(3);
    await db.query(
      "UPDATE public.gallery_items SET storage_path='secret-user/another/photo.jpg' WHERE id=$1",
      [ITEM],
    );
    expect(await sent()).toHaveLength(3);
    for (const r of await sent()) {
      expect(r.topic).toBe("ilwir-public-session:" + PUBLIC);
      expect(JSON.stringify(r)).not.toMatch(/secret-user|\.mov|\.jpg|photo|video/);
    }
  });
});
