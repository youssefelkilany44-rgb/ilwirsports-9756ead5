import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const ADMIN = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const HASH_A = "1234567890abcdef";
const HASH_B = "abcdef1234567890";
const migration = readFileSync(
  "supabase/migrations/20261111100000_spec036_dynamic_branding_publication.sql",
  "utf8",
);
const r236Migration = readFileSync(
  "supabase/migrations/20261121041500_spec036_r236_branding_publication_correctness.sql",
  "utf8",
);
const r238Migration = readFileSync(
  "supabase/migrations/20261121145000_spec036_r238_portrait_four_five.sql",
  "utf8",
);
let db: PGlite;

const iconPaths = (hash: string) =>
  Object.fromEntries(
    [
      "icon-192.png",
      "icon-512.png",
      "icon-maskable-512.png",
      "apple-touch-180.png",
      "favicon-16.png",
      "favicon-32.png",
    ].map((filename) => [filename, `sets/${hash}/${filename}`]),
  );

async function asActor(uid: string | null, role = "authenticated") {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('test.uid',$1,false)", [uid ?? ""]);
  await db.exec(`SET ROLE ${role}`);
}

async function iconPublish(hash: string, paths = iconPaths(hash)) {
  return db.query<{ id: string }>(
    "SELECT public.publish_branding_icon($1::text,$2::text,$3::jsonb) AS id",
    [hash, `sets/${hash}/master.png`, JSON.stringify(paths)],
  );
}

async function socialPublish(slot: string, hash: string, path?: string, heightOverride?: number) {
  const portrait = slot.endsWith("_portrait");
  return db.query<{ id: string }>(
    "SELECT public.publish_branding_social_asset($1::text,$2::text,$3::text,$4::integer,$5::integer,$6::text) AS id",
    [
      slot,
      hash,
      path ?? `social/${slot}/${hash}.jpg`,
      portrait ? 1080 : 1200,
      portrait ? (heightOverride ?? 1350) : 630,
      "image/jpeg",
    ],
  );
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE SCHEMA storage;
    CREATE TABLE storage.objects (
      bucket_id text NOT NULL,
      name text NOT NULL,
      PRIMARY KEY (bucket_id, name)
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT NULLIF(current_setting('test.uid',true),'')::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('admin','member');
    CREATE TABLE public.user_roles(user_id uuid NOT NULL, role public.app_role NOT NULL);
    CREATE FUNCTION public.has_role(p_uid uuid, p_role public.app_role)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
      AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles
        WHERE user_id=p_uid AND role=p_role) $$;
    CREATE TABLE public.branding_assets(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      version_hash text NOT NULL,
      master_icon_path text NOT NULL,
      generated_paths jsonb NOT NULL DEFAULT '{}'::jsonb,
      active boolean NOT NULL DEFAULT false,
      created_by uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    INSERT INTO public.user_roles(user_id,role) VALUES ('${ADMIN}','admin');
    GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;
  `);
  await db.exec(migration);
  await db.exec(r236Migration);
  await db.exec(r238Migration);
});
afterAll(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.exec("RESET ROLE");
  await db.query("SELECT set_config('test.uid','',false)");
  await db.exec(
    "TRUNCATE public.branding_publication_audit, public.branding_social_assets, public.branding_assets, storage.objects",
  );
  const paths = [HASH_A, HASH_B].flatMap((hash) => [
    `sets/${hash}/master.png`,
    ...Object.values(iconPaths(hash)),
    ...["global_wide", "global_portrait", "play_wide", "play_portrait"].map(
      (slot) => `social/${slot}/${hash}.jpg`,
    ),
  ]);
  const rows = paths.map((path) => `('branding','${path}')`).join(",");
  await db.exec(`INSERT INTO storage.objects(bucket_id,name) VALUES ${rows}`);
});

describe("Spec036 A50/A51 guarded branding publication — disposable PostgreSQL only", () => {
  it("is replay-safe after a manual production install without resetting published icon or duplicating policies", async () => {
    await asActor(ADMIN);
    await iconPublish(HASH_A);
    await db.exec("RESET ROLE");
    await db.exec(migration);
    // An old migration replay must be followed by both forward-only fixes.
    await db.exec(r236Migration);
    await db.exec(r238Migration);
    const active = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_assets WHERE active",
    );
    const policies = await db.query<{ policyname: string }>(
      "SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename IN ('branding_social_assets','branding_publication_audit') ORDER BY policyname",
    );
    expect(active.rows).toEqual([{ version_hash: HASH_A }]);
    expect(policies.rows.map((row) => row.policyname)).toEqual([
      "branding_audit_read_admin",
      "branding_social_read_admin",
    ]);
  });

  it("publishes complete icon set atomically with an audit creator, one active version", async () => {
    await asActor(ADMIN);
    await iconPublish(HASH_A);
    await iconPublish(HASH_B);
    await db.exec("RESET ROLE");
    const rows = await db.query<{ version_hash: string; active: boolean; created_by: string }>(
      "SELECT version_hash,active,created_by FROM public.branding_assets ORDER BY created_at,id",
    );
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows.filter((row) => row.active).map((row) => row.version_hash)).toEqual([HASH_B]);
    expect(rows.rows.every((row) => row.created_by === ADMIN)).toBe(true);
  });

  it("restores an earlier icon without inventing a new asset or changing social images", async () => {
    await asActor(ADMIN);
    const original = await iconPublish(HASH_A);
    await iconPublish(HASH_B);
    await socialPublish("play_wide", HASH_A);
    await db.query("SELECT public.restore_branding_icon($1::uuid)", [original.rows[0].id]);
    await db.exec("RESET ROLE");
    const icon = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_assets WHERE active",
    );
    const social = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_social_assets WHERE active",
    );
    expect(icon.rows).toEqual([{ version_hash: HASH_A }]);
    expect(social.rows).toEqual([{ version_hash: HASH_A }]);
  });

  it("rejects bad paths without deactivating an existing icon", async () => {
    await asActor(ADMIN);
    await iconPublish(HASH_A);
    await expect(
      iconPublish(HASH_B, {
        ...iconPaths(HASH_B),
        "icon-192.png": "https://evil.example/icon.png",
      }),
    ).rejects.toThrow();
    await db.exec("RESET ROLE");
    const rows = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_assets WHERE active",
    );
    expect(rows.rows.map((row) => row.version_hash)).toEqual([HASH_A]);
  });

  it("rejects nonexistent icon/image files without deactivating current publications", async () => {
    await asActor(ADMIN);
    await iconPublish(HASH_A);
    await socialPublish("play_wide", HASH_A);
    const missing = "fedcba0987654321";
    await expect(iconPublish(missing)).rejects.toThrow("Uploaded icon files not found");
    await expect(socialPublish("play_wide", missing)).rejects.toThrow(
      "Uploaded social image not found",
    );
    await db.exec("RESET ROLE");
    const icon = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_assets WHERE active",
    );
    const social = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_social_assets WHERE slot='play_wide' AND active",
    );
    expect(icon.rows).toEqual([{ version_hash: HASH_A }]);
    expect(social.rows).toEqual([{ version_hash: HASH_A }]);
  });

  it("denies non-admin icon and social publishing, and denies anonymous invocation", async () => {
    await asActor(MEMBER);
    await expect(iconPublish(HASH_A)).rejects.toThrow();
    await expect(socialPublish("play_wide", HASH_A)).rejects.toThrow();
    await asActor(null, "anon");
    await expect(socialPublish("global_wide", HASH_A)).rejects.toThrow();
  });

  it("allows independent global and /play image versions with no cross-slot replacement", async () => {
    await asActor(ADMIN);
    await socialPublish("global_wide", HASH_A);
    await socialPublish("play_wide", HASH_A);
    await socialPublish("play_wide", HASH_B);
    await db.exec("RESET ROLE");
    const active = await db.query<{ slot: string; version_hash: string }>(
      "SELECT slot,version_hash FROM public.branding_social_assets WHERE active ORDER BY slot",
    );
    expect(active.rows).toEqual([
      { slot: "global_wide", version_hash: HASH_A },
      { slot: "play_wide", version_hash: HASH_B },
    ]);
  });

  it("rolls back a slot to a prior version without replacing the other slot", async () => {
    await asActor(ADMIN);
    const old = await socialPublish("play_wide", HASH_A);
    await socialPublish("play_wide", HASH_B);
    await socialPublish("global_portrait", HASH_A);
    await db.query("SELECT public.restore_branding_social_asset($1::uuid)", [old.rows[0].id]);
    await db.exec("RESET ROLE");
    const active = await db.query<{ slot: string; version_hash: string }>(
      "SELECT slot,version_hash FROM public.branding_social_assets WHERE active ORDER BY slot",
    );
    expect(active.rows).toEqual([
      { slot: "global_portrait", version_hash: HASH_A },
      { slot: "play_wide", version_hash: HASH_A },
    ]);
  });

  it("audits publish/rollback actor and old/new versions without disclosing to non-admins", async () => {
    await asActor(ADMIN);
    const first = await iconPublish(HASH_A);
    await iconPublish(HASH_B);
    const socialFirst = await socialPublish("play_wide", HASH_A);
    await socialPublish("play_wide", HASH_B);
    await db.query("SELECT public.restore_branding_icon($1::uuid)", [first.rows[0].id]);
    await db.query("SELECT public.restore_branding_social_asset($1::uuid)", [
      socialFirst.rows[0].id,
    ]);
    await db.exec("RESET ROLE");
    const log = await db.query<{
      slot: string;
      action: string;
      actor: string;
      previous_asset_id: string | null;
      current_asset_id: string;
    }>(
      "SELECT slot,action,actor,previous_asset_id,current_asset_id FROM public.branding_publication_audit ORDER BY created_at,id",
    );
    expect(log.rows).toHaveLength(6);
    expect(log.rows.filter((entry) => entry.action.startsWith("restore_"))).toHaveLength(2);
    expect(log.rows.every((entry) => entry.actor === ADMIN)).toBe(true);
    expect(
      log.rows
        .filter((entry) => entry.action.startsWith("restore_"))
        .every((entry) => entry.previous_asset_id !== null && entry.current_asset_id),
    ).toBe(true);
    await asActor(MEMBER);
    const hidden = await db.query("SELECT * FROM public.branding_publication_audit");
    expect(hidden.rows).toEqual([]);
  });

  it("rejects invalid/mismatched social upload without losing a published version", async () => {
    await asActor(ADMIN);
    await socialPublish("play_wide", HASH_A);
    await expect(
      socialPublish("play_wide", HASH_B, `social/global_wide/${HASH_B}.jpg`),
    ).rejects.toThrow();
    await expect(socialPublish("not_valid", HASH_B)).rejects.toThrow();
    await db.exec("RESET ROLE");
    const current = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_social_assets WHERE slot='play_wide' AND active",
    );
    expect(current.rows).toEqual([{ version_hash: HASH_A }]);
  });
});

describe("Spec036 R236 reversible image selection and publication-read permissions", () => {
  it("allows trusted metadata projection but denies anonymous table SELECT", async () => {
    const granted = await db.query<{ allowed: boolean }>(
      "SELECT has_table_privilege('service_role','public.branding_social_assets','SELECT') AS allowed",
    );
    expect(granted.rows[0]?.allowed).toBe(true);
    const anonymous = await db.query<{ allowed: boolean }>(
      "SELECT has_table_privilege('anon','public.branding_social_assets','SELECT') AS allowed",
    );
    expect(anonymous.rows[0]?.allowed).toBe(false);
  });

  it("switching /play wide and portrait atomically keeps only the newest selected format", async () => {
    await asActor(ADMIN);
    await socialPublish("global_wide", HASH_A);
    await socialPublish("play_portrait", HASH_A);
    await socialPublish("play_wide", HASH_B);
    await db.exec("RESET ROLE");
    let rows = await db.query<{ slot: string }>(
      "SELECT slot FROM public.branding_social_assets WHERE active ORDER BY slot",
    );
    expect(rows.rows.map(({ slot }) => slot)).toEqual(["global_wide", "play_wide"]);
    await asActor(ADMIN);
    await socialPublish("play_portrait", HASH_B);
    await db.exec("RESET ROLE");
    rows = await db.query<{ slot: string }>(
      "SELECT slot FROM public.branding_social_assets WHERE active ORDER BY slot",
    );
    expect(rows.rows.map(({ slot }) => slot)).toEqual(["global_wide", "play_portrait"]);
  });

  it("unpublishes only the selected format and preserves restore history", async () => {
    await asActor(ADMIN);
    const created = await socialPublish("play_wide", HASH_A);
    const iconCreated = await iconPublish(HASH_A);
    const cleared = await db.query<{ id: string }>(
      "SELECT public.clear_branding_social_asset('play_wide') AS id",
    );
    expect(cleared.rows[0]?.id).toBe(created.rows[0]?.id);
    await db.query("SELECT public.clear_branding_icon()");
    await db.exec("RESET ROLE");
    const active = await db.query<{ slot: string }>(
      "SELECT slot FROM public.branding_social_assets WHERE active",
    );
    expect(active.rows).toHaveLength(0);
    const historic = await db.query<{ id: string }>(
      "SELECT id FROM public.branding_social_assets WHERE slot='play_wide'",
    );
    expect(historic.rows.map(({ id }) => id)).toEqual([created.rows[0].id]);
    const icons = await db.query<{ id: string; active: boolean }>(
      "SELECT id,active FROM public.branding_assets",
    );
    expect(icons.rows).toEqual([{ id: iconCreated.rows[0].id, active: false }]);
    await asActor(ADMIN);
    await db.query("SELECT public.restore_branding_social_asset($1::uuid)", [created.rows[0].id]);
    await db.query("SELECT public.restore_branding_icon($1::uuid)", [iconCreated.rows[0].id]);
    await db.exec("RESET ROLE");
    const restored = await db.query<{ slot: string }>(
      "SELECT slot FROM public.branding_social_assets WHERE active",
    );
    expect(restored.rows.map(({ slot }) => slot)).toEqual(["play_wide"]);
  });

  it("denies non-admin unpublishing and never damages active publication", async () => {
    await asActor(ADMIN);
    await socialPublish("global_wide", HASH_A);
    await asActor(MEMBER);
    await expect(
      db.query("SELECT public.clear_branding_social_asset('global_wide')"),
    ).rejects.toThrow();
    await expect(db.query("SELECT public.clear_branding_icon()")).rejects.toThrow();
    await db.exec("RESET ROLE");
    const rows = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_social_assets WHERE slot='global_wide' AND active",
    );
    expect(rows.rows).toEqual([{ version_hash: HASH_A }]);
  });
});

describe("Spec036 R236 migration of earlier dual-format publications", () => {
  it("keeps the latest /play format and retains earlier portrait in restorable history", async () => {
    await db.exec(`
      INSERT INTO public.branding_social_assets
        (slot,version_hash,storage_path,mime_type,width,height,created_by,active,created_at)
      VALUES
        ('play_portrait','${HASH_A}','social/play_portrait/${HASH_A}.jpg','image/jpeg',
         1080,1920,'${ADMIN}',true,'2026-11-20T18:55:57Z'),
        ('play_wide','${HASH_B}','social/play_wide/${HASH_B}.jpg','image/jpeg',
         1200,630,'${ADMIN}',true,'2026-11-20T18:59:13Z');
    `);
    await db.exec(r236Migration);
    await db.exec(r238Migration);
    const active = await db.query<{ slot: string }>(
      "SELECT slot FROM public.branding_social_assets WHERE active",
    );
    expect(active.rows).toEqual([{ slot: "play_wide" }]);
    const saved = await db.query<{ slot: string; active: boolean }>(
      "SELECT slot,active FROM public.branding_social_assets ORDER BY slot",
    );
    expect(saved.rows).toEqual([
      { slot: "play_portrait", active: false },
      { slot: "play_wide", active: true },
    ]);
  });
});

describe("Spec036 R238 legacy-safe four-to-five publication", () => {
  it("publishes 1080×1350 to portrait, keeps unrelated global wide active and supports legacy restoration", async () => {
    await asActor(ADMIN);
    await socialPublish("global_wide", HASH_A);
    await socialPublish("play_portrait", HASH_A, undefined, 1920);
    await socialPublish("play_portrait", HASH_B);
    await db.exec("RESET ROLE");
    let rows = await db.query<{ slot: string; height: number; active: boolean }>(
      "SELECT slot,height,active FROM public.branding_social_assets ORDER BY slot,height DESC",
    );
    expect(rows.rows).toEqual([
      { slot: "global_wide", height: 630, active: true },
      { slot: "play_portrait", height: 1920, active: false },
      { slot: "play_portrait", height: 1350, active: true },
    ]);
    await asActor(ADMIN);
    const prior = await db.query<{ id: string }>(
      "SELECT id FROM public.branding_social_assets WHERE slot='play_portrait' AND height=1920",
    );
    await db.query("SELECT public.restore_branding_social_asset($1::uuid)", [prior.rows[0].id]);
    await db.exec("RESET ROLE");
    rows = await db.query<{ slot: string; height: number; active: boolean }>(
      "SELECT slot,height,active FROM public.branding_social_assets ORDER BY slot,height DESC",
    );
    expect(rows.rows[1]).toEqual({ slot: "play_portrait", height: 1920, active: true });
    expect(rows.rows[2]).toEqual({ slot: "play_portrait", height: 1350, active: false });
  });

  it("rejects malformed null or wrong-sized publications while preserving current selection", async () => {
    await asActor(ADMIN);
    await socialPublish("play_portrait", HASH_A);
    await expect(socialPublish("play_portrait", HASH_B, undefined, 1400)).rejects.toThrow();
    await expect(
      db.query(
        "SELECT public.publish_branding_social_asset(NULL,$1::text,$2::text,1080,1350,'image/jpeg')",
        [HASH_B, `social/play_portrait/${HASH_B}.jpg`],
      ),
    ).rejects.toThrow();
    await db.exec("RESET ROLE");
    const rows = await db.query<{ version_hash: string }>(
      "SELECT version_hash FROM public.branding_social_assets WHERE slot='play_portrait' AND active",
    );
    expect(rows.rows).toEqual([{ version_hash: HASH_A }]);
  });

  it("keeps the new SQL admin-only, audited, content-addressed, transactional", () => {
    expect(r238Migration).toContain("p_height IN (1350,1920)");
    expect(r238Migration).toContain("public.has_role(auth.uid(),'admin'::public.app_role)");
    expect(r238Migration).toContain("pg_advisory_xact_lock");
    expect(r238Migration).toContain("ON CONFLICT (slot,version_hash) DO UPDATE SET active=true");
    expect(r238Migration).toContain("branding_publication_audit");
    expect(r238Migration).toContain("REVOKE ALL ON FUNCTION public.publish_branding_social_asset");
    expect(r238Migration).toContain("FROM PUBLIC, anon");
    expect(r238Migration).toContain("TO authenticated");
    expect(r238Migration).not.toContain("TRUNCATE");
  });
});
