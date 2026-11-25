// @vitest-environment node
import { createHash } from "node:crypto";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  createMediaUpload,
  finalizeMediaUpload,
  getMediaUploadCapabilities,
  readVerifiedMediaAsset,
} from "@/lib/store/media-library.server";
import { makeGlbReceipt, readGlbReceipt } from "@/lib/store/media-model-receipt";
import { inspectStaticGlb } from "@/lib/store/media-glb";
import { packGlb, triangleFixture } from "./fixtures/media-glb";

const fake = vi.hoisted(() => ({
  staff: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
  bucket: vi.fn(),
  staging: { info: vi.fn(), download: vi.fn(), remove: vi.fn(), createSignedUploadUrl: vi.fn() },
  published: { info: vi.fn(), upload: vi.fn(), getPublicUrl: vi.fn() },
}));
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaff: fake.staff,
  STORE_WRITE_ROLES: ["admin", "super_admin", "store_manager"],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: fake.from,
    rpc: fake.rpc,
    storage: {
      from: (name: string) => (name === "store-media-staging" ? fake.staging : fake.published),
      getBucket: fake.bucket,
    },
  },
}));
const actor = "03000000-0000-4000-8000-000000000001";
const jobId = "03000000-0000-4000-8000-000000000002";
const assetId = "03000000-0000-4000-8000-000000000003";
let bytes: Uint8Array,
  digest: string,
  job: Record<string, unknown>,
  stored: Record<string, unknown> | null;
const hash = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

function query(table: string) {
  const filters = new Map<string, unknown>();
  let patch: Record<string, unknown> | null = null;
  const result = () => {
    if (table === "store_media_assets") return { data: stored, error: null };
    if (table !== "store_media_uploads") throw new Error("Unexpected table");
    if ([...filters].some(([key, value]) => job[key] !== value)) return { data: null, error: null };
    if (patch) job = { ...job, ...patch };
    return { data: { ...job }, error: null };
  };
  const q = {
    select: () => q,
    eq: (key: string, value: unknown) => {
      filters.set(key, value);
      return q;
    },
    update: (value: Record<string, unknown>) => {
      patch = value;
      return q;
    },
    maybeSingle: async () => result(),
    single: async () => result(),
    then: (resolve: (value: ReturnType<typeof result>) => unknown) =>
      Promise.resolve(result()).then(resolve),
  };
  return q;
}
function replaceBytes(value: Uint8Array) {
  bytes = value;
  digest = hash(bytes);
  job.bytes = bytes.byteLength;
}
beforeEach(() => {
  vi.clearAllMocks();
  const f = triangleFixture();
  bytes = packGlb(f.json, f.binary);
  digest = hash(bytes);
  stored = null;
  job = {
    id: jobId,
    actor,
    name: "Triangle",
    folder: "models",
    mime: "model/gltf-binary",
    bytes: bytes.byteLength,
    state: "pending",
    attempts: 0,
    lease: null,
    lease_until: null,
    failure: null,
    asset_id: null,
    expires_at: new Date(Date.now() + 3_600_000).toISOString(),
    origin_kind: "upload",
    origin_source_id: null,
    origin_source_sha: null,
    origin_url: null,
    origin_transform: null,
    expected_sha256: null,
    output_width: null,
    output_height: null,
  };
  fake.staff.mockImplementation(async (who: string) => {
    if (who !== actor) throw new Error("Denied");
  });
  fake.from.mockImplementation(query);
  fake.bucket.mockImplementation(async (name: string) => ({
    data: { public: name === "store-assets" },
    error: null,
  }));
  fake.published.getPublicUrl.mockImplementation((path: string) => ({
    data: { publicUrl: "https://media.example/storage/v1/object/public/store-assets/" + path },
  }));
  fake.staging.info.mockImplementation(async () => ({
    data: { size: bytes.byteLength },
    error: null,
  }));
  fake.staging.download.mockImplementation(async () => ({
    data: new Blob([Uint8Array.from(bytes).buffer]),
    error: null,
  }));
  fake.staging.remove.mockResolvedValue({ data: [], error: null });
  fake.published.info.mockImplementation(async () => ({
    data: { size: bytes.byteLength },
    error: null,
  }));
  fake.published.upload.mockResolvedValue({ data: {}, error: null });
  fake.rpc.mockImplementation(async (name: string, params?: Record<string, unknown>) => {
    if (name === "store_media_model_capability_v1")
      return {
        data: { enabled: true, profile: "ilwir-glb-static-v1", policyVersion: 1 },
        error: null,
      };
    if (name !== "finish_store_media_upload_v2" || !params)
      throw new Error("Wrong model finish authority");
    stored = {
      id: assetId,
      sha256: params.p_sha,
      path: params.p_path,
      mime: "model/gltf-binary",
      bytes: bytes.byteLength,
      name: "Triangle",
      folder: "models",
      alt: "",
      focal_x: 0.5,
      focal_y: 0.5,
      version: 1,
      archived: false,
      inspection: params.p_inspection,
    };
    job = { ...job, state: "ready", asset_id: assetId, lease: null, lease_until: null };
    return { data: stored, error: null };
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(Uint8Array.from(bytes).buffer, {
          headers: {
            "content-type": "model/gltf-binary",
            "content-length": String(bytes.byteLength),
          },
        }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("capability-gated GLB upload and read-back", () => {
  it("fails closed when the migration or storage capability is unavailable without exposing diagnostics", async () => {
    fake.rpc.mockResolvedValue({ data: null, error: { message: "private backend detail" } });
    expect(await getMediaUploadCapabilities(actor)).toEqual({
      modelsAvailable: false,
      modelProfile: null,
      documentsAvailable: false,
    });
    await expect(
      createMediaUpload(actor, {
        requestId: jobId,
        name: "Triangle.glb",
        mime: "model/gltf-binary",
        bytes: bytes.byteLength,
        publicLicensed: true,
      }),
    ).rejects.toThrow("not available");
    expect(fake.from).not.toHaveBeenCalled();
    expect(fake.staging.createSignedUploadUrl).not.toHaveBeenCalled();
  });
  it("checks verified staff authority before capability or storage access", async () => {
    await expect(getMediaUploadCapabilities("outsider")).rejects.toThrow("Denied");
    expect(fake.rpc).not.toHaveBeenCalled();
    expect(fake.bucket).not.toHaveBeenCalled();
  });
  it("still refuses public PDF instead of pretending GLB inspection scans documents", async () => {
    await expect(
      createMediaUpload(actor, {
        requestId: jobId,
        name: "Document.pdf",
        mime: "application/pdf",
        bytes: 100,
        publicLicensed: true,
      }),
    ).rejects.toThrow("document scanning");
    expect(fake.from).not.toHaveBeenCalled();
  });
  it("validates real geometry, reads published bytes and commits the exact v2 receipt", async () => {
    const result = await finalizeMediaUpload(actor, jobId);
    const inspection = readGlbReceipt(result.asset);
    expect(inspection).toMatchObject({
      sha256: digest,
      bytes: bytes.byteLength,
      summary: { triangleCount: 1, vertexCount: 3, texturePixels: 0 },
    });
    expect(result.replayed).toBe(false);
    expect(fake.rpc).toHaveBeenCalledWith(
      "finish_store_media_upload_v2",
      expect.objectContaining({
        p_actor: actor,
        p_job: jobId,
        p_sha: digest,
        p_path: "library/" + digest + ".glb",
        p_inspection: inspection,
      }),
    );
    expect(fake.rpc.mock.calls.some(([name]) => name === "finish_store_media_upload")).toBe(false);
    expect(fake.staging.remove).toHaveBeenCalledWith([actor + "/" + jobId]);
    expect(job.state).toBe("ready");
  });
  it("refuses authored external resources before publication or receipt commit", async () => {
    const f = triangleFixture();
    f.json.buffers[0].uri = "https://outside.invalid/geometry.bin";
    replaceBytes(packGlb(f.json, f.binary));
    await expect(finalizeMediaUpload(actor, jobId)).rejects.toThrow("Unsupported GLB");
    expect(fake.published.upload).not.toHaveBeenCalled();
    expect(fake.rpc.mock.calls.some(([name]) => name === "finish_store_media_upload_v2")).toBe(
      false,
    );
    expect(job.state).toBe("failed");
  });
  it("does not issue a ready receipt when public read-back bytes differ", async () => {
    const wrong = Uint8Array.from(bytes);
    wrong[wrong.length - 1] ^= 1;
    vi.mocked(fetch).mockResolvedValue(
      new Response(wrong.buffer, { headers: { "content-type": "model/gltf-binary" } }),
    );
    await expect(finalizeMediaUpload(actor, jobId)).rejects.toThrow("byte verification failed");
    expect(fake.rpc.mock.calls.some(([name]) => name === "finish_store_media_upload_v2")).toBe(
      false,
    );
    expect(fake.staging.remove).not.toHaveBeenCalled();
    expect(job.state).toBe("failed");
  });
  it("recovers a ready job from its immutable receipt without publishing or finishing again", async () => {
    const first = await finalizeMediaUpload(actor, jobId);
    fake.published.upload.mockClear();
    fake.rpc.mockClear();
    const result = await finalizeMediaUpload(actor, jobId);
    expect(result).toEqual({ asset: first.asset, replayed: true });
    expect(fake.published.upload).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
  });
  it("rechecks actual geometry against the stored inspection on verified reads", async () => {
    await finalizeMediaUpload(actor, jobId);
    const summary = inspectStaticGlb(bytes).summary;
    stored = {
      ...stored,
      inspection: makeGlbReceipt(digest, bytes.byteLength, {
        ...summary,
        triangleCount: 2,
        texturePixels: 0,
      }),
    };
    await expect(readVerifiedMediaAsset(actor, assetId)).rejects.toThrow("does not match");
  });
});
