// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const actor = "03000000-0000-4000-8000-000000000001";
const outsider = "03000000-0000-4000-8000-000000000002";
const lease = "03000000-0000-4000-8000-000000000003";
const sha = "a".repeat(64);
const path = `library/${sha}.glb`;
const receipt = {
  profile: "ilwir-glb-static-v1",
  sha256: sha,
  mime: "model/gltf-binary",
  bytes: 128,
  summary: {
    policyVersion: 1,
    nodeCount: 1,
    meshCount: 1,
    primitiveCount: 1,
    vertexCount: 3,
    triangleCount: 1,
    materialCount: 0,
    textureCount: 0,
    texturePixels: 0,
    geometryBytes: 108,
    worldBounds: { min: [0, 0, 0], max: [1, 1, 0] },
  },
};
const db = new PGlite();
beforeAll(async () => {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects(bucket_id text); ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE TYPE public.app_role AS ENUM('admin','super_admin','store_manager');
    CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE SQL AS
      'SELECT $1 = ''${actor}''::uuid AND $2 = ''admin''::public.app_role';`);
  await db.exec(
    readFileSync("supabase/migrations/20261124223100_omnicommerce_media_library.sql", "utf8"),
  );
  await db.exec(readFileSync("specs/omnicommerce-agent03-media/media-lineage.sql", "utf8"));
  await db.exec(
    "INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('store-assets','store-assets',true,20971520,ARRAY['image/jpeg','image/png'])",
  );
  await db.exec(
    readFileSync("specs/omnicommerce-agent03-media/media-model-validation.sql", "utf8"),
  );
}, 30000);
afterAll(() => db.close());
async function job(
  options: { mime?: string; origin?: string; expired?: boolean; expiredLease?: boolean } = {},
) {
  const id = crypto.randomUUID();
  await db.query(
    `INSERT INTO public.store_media_uploads(id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,expires_at,origin_kind)
    VALUES($1,$2,'Static model','models',$3,128,'processing',1,$4,
      now()+CASE WHEN $5 THEN interval '-1 minute' ELSE interval '5 minutes' END,
      now()+CASE WHEN $6 THEN interval '-1 minute' ELSE interval '1 hour' END,$7)`,
    [
      id,
      actor,
      options.mime ?? "model/gltf-binary",
      lease,
      options.expiredLease ?? false,
      options.expired ?? false,
      options.origin ?? "upload",
    ],
  );
  return id;
}
const finish = (
  id: string,
  inspection: unknown = receipt,
  who = actor,
  heldLease = lease,
  storagePath = path,
) =>
  db.query<{ id: string; inspection: typeof receipt }>(
    "SELECT id,inspection FROM public.finish_store_media_upload_v2($1,$2,$3,$4,$5,$6::jsonb)",
    [who, id, heldLease, sha, storagePath, JSON.stringify(inspection)],
  );
const valid = async (value: unknown) =>
  (
    await db.query<{ valid: boolean }>(
      "SELECT public.valid_store_glb_inspection_v1($1::jsonb,$2,128) AS valid",
      [JSON.stringify(value), sha],
    )
  ).rows[0].valid;

describe("static GLB SQL receipt authority", () => {
  it("keeps customer ACLs denied and exposes only the reviewed storage capability", async () => {
    const acl = await db.query(
      "SELECT has_function_privilege('anon','public.finish_store_media_upload_v2(uuid,uuid,uuid,text,text,jsonb)','EXECUTE') AS anon,has_function_privilege('authenticated','public.store_media_model_capability_v1()','EXECUTE') AS customer,has_function_privilege('service_role','public.finish_store_media_upload_v2(uuid,uuid,uuid,text,text,jsonb)','EXECUTE') AS service",
    );
    expect(acl.rows[0]).toEqual({ anon: false, customer: false, service: true });
    const capability = await db.query<{ value: unknown }>(
      "SELECT public.store_media_model_capability_v1() AS value",
    );
    expect(capability.rows[0].value).toEqual({
      enabled: true,
      profile: "ilwir-glb-static-v1",
      policyVersion: 1,
    });
    const buckets = await db.query<{ id: string; public: boolean; allowed_mime_types: string[] }>(
      "SELECT id,public,allowed_mime_types FROM storage.buckets ORDER BY id",
    );
    expect(buckets.rows.find((b) => b.id === "store-media-staging")?.public).toBe(false);
    expect(buckets.rows.find((b) => b.id === "store-assets")?.allowed_mime_types).toEqual([
      "image/jpeg",
      "image/png",
      "model/gltf-binary",
    ]);
  });
  it("rejects null, forged identity, unknown metadata and out-of-budget summaries", async () => {
    expect(await valid(receipt)).toBe(true);
    const bad: unknown[] = [
      null,
      { ...receipt, sha256: "b".repeat(64) },
      { ...receipt, bytes: 127 },
      { ...receipt, bytes: "128" },
      { ...receipt, sourceUrl: "https://outside.invalid/model.glb" },
      { ...receipt, summary: { ...receipt.summary, nodeCount: -1 } },
      { ...receipt, summary: { ...receipt.summary, triangleCount: 200001 } },
      { ...receipt, summary: { ...receipt.summary, primitiveCount: 1.5 } },
      { ...receipt, summary: { ...receipt.summary, geometryBytes: 16777217 } },
      { ...receipt, summary: { ...receipt.summary, textureCount: 1 } },
      {
        ...receipt,
        summary: { ...receipt.summary, worldBounds: { min: [2, 0, 0], max: [1, 1, 0] } },
      },
      {
        ...receipt,
        summary: { ...receipt.summary, worldBounds: { min: [0, 0, 0], max: [1000001, 1, 0] } },
      },
      {
        ...receipt,
        summary: { ...receipt.summary, worldBounds: { min: [0, 0, 0], max: ["NaN", 1, 0] } },
      },
    ];
    for (const value of bad) expect(await valid(value)).toBe(false);
  });
  it("requires the current owned lease, unexpired job, allowed actor and direct-upload origin", async () => {
    const id = await job();
    await expect(finish(id, receipt, outsider)).rejects.toThrow("media_forbidden");
    await expect(finish(id, receipt, actor, crypto.randomUUID())).rejects.toThrow(
      "media_lease_lost",
    );
    await expect(finish(id, receipt, actor, lease, `library/${sha}.png`)).rejects.toThrow(
      "media_model_inspection_invalid",
    );
    await expect(finish(await job({ expired: true }))).rejects.toThrow("media_lease_lost");
    await expect(finish(await job({ expiredLease: true }))).rejects.toThrow("media_lease_lost");
    await expect(finish(await job({ origin: "legacy" }))).rejects.toThrow(
      "media_model_inspection_invalid",
    );
    await expect(finish(await job({ mime: "image/png" }))).rejects.toThrow(
      "media_model_inspection_invalid",
    );
  });
  it("atomically records exact inspection, deduplicates matching bytes and refuses changed receipts", async () => {
    const firstJob = await job();
    const first = await finish(firstJob);
    expect(first.rows[0].inspection).toEqual(receipt);
    expect((await finish(await job())).rows[0].id).toBe(first.rows[0].id);
    const changed = { ...receipt, summary: { ...receipt.summary, geometryBytes: 120 } };
    await expect(finish(await job(), changed)).rejects.toThrow("media_conflict");
    const state = await db.query<{ state: string; asset_id: string; lease: string | null }>(
      "SELECT state,asset_id,lease FROM public.store_media_uploads WHERE id=$1",
      [firstJob],
    );
    expect(state.rows[0]).toEqual({ state: "ready", asset_id: first.rows[0].id, lease: null });
    await expect(finish(firstJob)).rejects.toThrow("media_lease_lost");
    await expect(
      db.query("UPDATE public.store_media_assets SET inspection=$1::jsonb WHERE id=$2", [
        JSON.stringify(changed),
        first.rows[0].id,
      ]),
    ).rejects.toThrow("media_inspection_immutable");
    await db.query(
      "UPDATE public.store_media_assets SET name='Updated label',alt='Model caption',version=version+1 WHERE id=$1",
      [first.rows[0].id],
    );
  });
  it("blocks direct service-role model insert and forged ready transition", async () => {
    const pending = await job();
    await db.exec("SET ROLE service_role");
    try {
      await expect(
        db.query(
          "INSERT INTO public.store_media_assets(sha256,path,mime,bytes,name,folder,actor,inspection) VALUES($1,$2,'model/gltf-binary',128,'forged','',$3,$4::jsonb)",
          [sha, path, actor, JSON.stringify(receipt)],
        ),
      ).rejects.toThrow("media_model_receipt_requires_authority");
      await expect(
        db.query(
          "UPDATE public.store_media_uploads SET state='ready',asset_id=(SELECT id FROM public.store_media_assets WHERE sha256=$1),lease=NULL,lease_until=NULL WHERE id=$2",
          [sha, pending],
        ),
      ).rejects.toThrow("media_receipt_requires_authority");
    } finally {
      await db.exec("RESET ROLE");
    }
  });
  it("leaves the legacy six-format finish function intact and refuses GLB through it", async () => {
    for (const [mime, ext] of [
      ["image/jpeg", "jpg"],
      ["image/png", "png"],
      ["image/webp", "webp"],
      ["image/gif", "gif"],
      ["video/mp4", "mp4"],
      ["video/webm", "webm"],
    ]) {
      const id = await job({ mime });
      const digest = crypto.randomUUID().replace(/-/g, "").repeat(2);
      const result = await db.query<{ inspection: unknown }>(
        "SELECT inspection FROM public.finish_store_media_upload($1,$2,$3,$4,$5)",
        [actor, id, lease, digest, `library/${digest}.${ext}`],
      );
      expect(result.rows[0].inspection).toBeNull();
    }
    await expect(
      db.query("SELECT public.finish_store_media_upload($1,$2,$3,$4,$5)", [
        actor,
        await job(),
        lease,
        sha,
        path,
      ]),
    ).rejects.toThrow("media_invalid_digest");
  });
  it("disables capability when real bucket size or privacy no longer satisfies the contract", async () => {
    await db.exec("UPDATE storage.buckets SET file_size_limit=1024 WHERE id='store-assets'");
    expect(
      (
        await db.query<{ value: { enabled: boolean } }>(
          "SELECT public.store_media_model_capability_v1() AS value",
        )
      ).rows[0].value.enabled,
    ).toBe(false);
    await db.exec(
      "UPDATE storage.buckets SET file_size_limit=20971520 WHERE id='store-assets'; UPDATE storage.buckets SET public=true WHERE id='store-media-staging'",
    );
    expect(
      (
        await db.query<{ value: { enabled: boolean } }>(
          "SELECT public.store_media_model_capability_v1() AS value",
        )
      ).rows[0].value.enabled,
    ).toBe(false);
  });
});
