import { GLB_STATIC_PROFILE } from "./media-glb";
import { makeGlbReceipt, readGlbReceipt, type GlbReceipt } from "./media-model-receipt";
import { canonicalJson } from "./mutation-protocol.server";
import { readCappedResponseBody } from "@/lib/capped-response-body.server";
import { verifyGif, MAX_GIF_BYTES } from "./media-gif";
import { isRasterMime, mediaTransformSchema } from "./media-raster";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import {
  MEDIA_MAX,
  detectMediaMime,
  mediaPath,
  mediaCreateSchema,
  mediaListSchema,
  mediaEditSchema,
  mediaJobsListSchema,
  mediaImportSchema,
  type MediaAsset,
  type MediaJob,
  type MediaMime,
} from "./media-library";
const db = supabaseAdmin as unknown as SupabaseClient;
const staging = supabaseAdmin.storage.from("store-media-staging");
const published = supabaseAdmin.storage.from("store-assets");
const asset = (row: Omit<MediaAsset, "publicUrl">): MediaAsset => ({
  ...row,
  publicUrl: published.getPublicUrl(row.path).data.publicUrl,
});
async function staff(actor: string) {
  await assertStaff(actor, STORE_WRITE_ROLES);
}
async function privateStaging() {
  const { data, error } = await supabaseAdmin.storage.getBucket("store-media-staging");
  if (error || !data || data.public !== false)
    throw new Error("Private staging is unavailable or misconfigured.");
}
function ensurePublishable(mime: string) {
  if (mime === "application/pdf")
    throw new Error(
      "Public PDF uploads are held until document scanning is available. Paid originals belong in private product storage.",
    );
}
export async function getMediaUploadCapabilities(actor: string) {
  await staff(actor);
  const { data, error } = await db.rpc("store_media_model_capability_v1");
  const modelsAvailable =
    !error &&
    data?.enabled === true &&
    data?.profile === GLB_STATIC_PROFILE &&
    data?.policyVersion === 1;
  return {
    modelsAvailable,
    modelProfile: modelsAvailable ? GLB_STATIC_PROFILE : null,
    documentsAvailable: false as const,
  };
}
async function requireModelCapability(actor: string) {
  if (!(await getMediaUploadCapabilities(actor)).modelsAvailable)
    throw new Error(
      "Static GLB uploads are not available yet. Existing image and video uploads remain available.",
    );
}
async function digest(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
async function verifyPublicBytes(a: { path: string; mime: string; bytes: number; sha256: string }) {
  const url = published.getPublicUrl(a.path).data.publicUrl;
  const response = await fetch(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(15000),
    headers: { accept: a.mime },
  });
  if (
    !response.ok ||
    response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== a.mime
  ) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("Public asset HTTP or content type verification failed.");
  }
  const raw = await readCappedResponseBody(response, a.bytes);
  if (
    raw.byteLength !== a.bytes ||
    (await digest(Uint8Array.from(raw).buffer)) !== a.sha256 ||
    detectMediaMime(raw) !== a.mime
  )
    throw new Error("Public asset byte verification failed.");
  return raw;
}
function check(error: unknown) {
  if (error) throw new Error("Media library unavailable. Check database and storage setup.");
}
type MediaOrigin = {
  origin_kind: "legacy" | "upload" | "import" | "derivative";
  origin_source_id: string | null;
  origin_source_sha: string | null;
  origin_url: string | null;
  origin_transform: {
    mode: "contain" | "crop";
    width: number;
    height: number;
    focalX: number;
    focalY: number;
  } | null;
  expected_sha256: string | null;
  output_width: number | null;
  output_height: number | null;
};
const uploadOrigin: MediaOrigin = {
  origin_kind: "upload",
  origin_source_id: null,
  origin_source_sha: null,
  origin_url: null,
  origin_transform: null,
  expected_sha256: null,
  output_width: null,
  output_height: null,
};
const originColumns =
  "origin_kind,origin_source_id,origin_source_sha,origin_url,origin_transform,expected_sha256,output_width,output_height";
const getOrigin = (row: MediaOrigin): MediaOrigin => ({
  origin_kind: row.origin_kind,
  origin_source_id: row.origin_source_id,
  origin_source_sha: row.origin_source_sha,
  origin_url: row.origin_url,
  origin_transform: row.origin_transform,
  expected_sha256: row.expected_sha256,
  output_width: row.output_width,
  output_height: row.output_height,
});
async function ensureJob(actor: string, input: unknown, origin: MediaOrigin = uploadOrigin) {
  await staff(actor);
  const d = mediaCreateSchema.parse(input);
  ensurePublishable(d.mime);
  if (d.mime === "model/gltf-binary") {
    if (origin.origin_kind !== "upload" || d.bytes < 28)
      throw new Error("Use a complete static GLB file upload.");
    await requireModelCapability(actor);
  }
  if (d.mime === "image/gif" && d.bytes > MAX_GIF_BYTES)
    throw new Error("GIF must be at most 4 MB.");
  if (isRasterMime(d.mime) && d.bytes > 8 * 1024 * 1024)
    throw new Error("Raster must be at most 8 MB.");
  await privateStaging();
  const id = d.requestId;
  const { error } = await db
    .from("store_media_uploads")
    .insert({ id, actor, name: d.name, folder: d.folder, mime: d.mime, bytes: d.bytes, ...origin });
  if (error && error.code !== "23505") check(error);
  const job = await getJob(actor, id);
  if (
    job.name !== d.name ||
    job.folder !== d.folder ||
    job.mime !== d.mime ||
    job.bytes !== d.bytes ||
    canonicalJson(getOrigin(job)) !== canonicalJson(origin)
  )
    throw new Error("Upload request ID conflict.");
  return job;
}
export async function createMediaUpload(actor: string, input: unknown) {
  const job = await ensureJob(actor, input),
    id = job.id;
  if (job.state !== "pending" || Date.parse(job.expires_at) <= Date.now())
    throw new Error("Upload already started or expired. Check status.");
  const path = actor + "/" + id;
  const { data, error: signError } = await staging.createSignedUploadUrl(path, { upsert: false });
  if (signError || !data) {
    await db
      .from("store_media_uploads")
      .update({ state: "failed", failure: "Could not sign upload" })
      .eq("id", id)
      .eq("actor", actor)
      .eq("state", "pending")
      .eq("attempts", job.attempts);
    throw new Error("Could not sign upload.");
  }
  return { id, path, token: data.token, signedUrl: data.signedUrl, expiresInSeconds: 7200 };
}
async function getJob(actor: string, id: string) {
  const { data, error } = await db
    .from("store_media_uploads")
    .select(
      "id,actor,name,folder,mime,bytes,state,attempts,lease,lease_until,failure,asset_id,expires_at," +
        originColumns,
    )
    .eq("id", id)
    .eq("actor", actor)
    .maybeSingle();
  check(error);
  if (!data) throw new Error("Upload not found.");
  return data as unknown as MediaJob &
    MediaOrigin & {
      actor: string;
      name: string;
      folder: string;
      mime: MediaMime;
      bytes: number;
      lease: string | null;
      lease_until: string | null;
    };
}
async function getAsset(id: string) {
  const { data, error } = await db.from("store_media_assets").select("*").eq("id", id).single();
  check(error);
  return asset(data);
}
export async function readVerifiedMediaAsset(actor: string, id: string, selectable = true) {
  await staff(actor);
  const a = await getAsset(id);
  if (
    !a ||
    a.path !== mediaPath(a.sha256, a.mime) ||
    a.bytes < 12 ||
    a.bytes > MEDIA_MAX ||
    (selectable && a.archived)
  )
    throw new Error("Asset is not available.");
  const { data: info, error: infoError } = await published.info(a.path);
  if (infoError || !info || info.size !== a.bytes)
    throw new Error("Asset storage verification failed.");
  const raw = await verifyPublicBytes(a);
  if (a.mime === "model/gltf-binary") {
    const receipt = readGlbReceipt(a);
    const summary = await (await import("./media-glb.server")).verifyStaticGlb(raw);
    if (canonicalJson(receipt.summary) !== canonicalJson(summary))
      throw new Error("Model inspection does not match the verified asset bytes.");
  }
  if (a.mime === "video/mp4" || a.mime === "video/webm")
    await (await import("./media-video.server")).verifyVideoContainer(raw, a.mime);
  return a;
}
export async function mediaUploadStatus(actor: string, id: string) {
  await staff(actor);
  const j = await getJob(actor, id);
  return {
    id: j.id,
    state: j.state,
    attempts: j.attempts,
    failure: j.failure,
    asset: j.asset_id ? await readVerifiedMediaAsset(actor, j.asset_id, false) : null,
    expiresAt: j.expires_at,
    origin: getOrigin(j),
  };
}
export async function finalizeMediaUpload(actor: string, id: string) {
  await staff(actor);
  const j = await getJob(actor, id);
  if (j.state === "ready" && j.asset_id)
    return { asset: await readVerifiedMediaAsset(actor, j.asset_id, false), replayed: true };
  ensurePublishable(j.mime);
  if (j.mime === "model/gltf-binary") await requireModelCapability(actor);
  await privateStaging();
  const { data: bucket, error: bucketError } =
    await supabaseAdmin.storage.getBucket("store-assets");
  if (bucketError || !bucket || bucket.public !== true)
    throw new Error("Public artwork bucket unavailable.");
  if (j.state === "cancelled" || j.attempts >= 3 || Date.parse(j.expires_at) <= Date.now())
    throw new Error("Upload cancelled, expired or retry limit reached.");
  if (j.state === "processing" && Date.parse(j.lease_until ?? "") > Date.now())
    throw new Error("Upload is already processing.");
  const lease = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + 300000).toISOString();
  const { data: claim, error: claimError } = await db
    .from("store_media_uploads")
    .update({
      state: "processing",
      attempts: j.attempts + 1,
      lease,
      lease_until: leaseUntil,
      failure: null,
    })
    .eq("id", id)
    .eq("actor", actor)
    .eq("state", j.state)
    .eq("attempts", j.attempts)
    .select("id")
    .maybeSingle();
  check(claimError);
  if (!claim) throw new Error("Upload state changed. Refresh status.");
  try {
    const stagedPath = actor + "/" + id;
    const { data: info, error: infoError } = await staging.info(stagedPath);
    if (infoError || !info || info.size !== j.bytes || info.size > MEDIA_MAX)
      throw new Error("Uploaded size does not match the declared file.");
    const { data: blob, error: readError } = await staging.download(stagedPath);
    if (readError || !blob || blob.size !== j.bytes)
      throw new Error("Private staging read-back failed.");
    const bytes = await blob.arrayBuffer();
    const mime = detectMediaMime(new Uint8Array(bytes));
    if (mime !== j.mime)
      throw new Error("Uploaded bytes do not match the declared supported format.");
    let modelReceipt: GlbReceipt | null = null;
    if (mime === "model/gltf-binary") {
      const summary = await (
        await import("./media-glb.server")
      ).verifyStaticGlb(new Uint8Array(bytes));
      modelReceipt = makeGlbReceipt(await digest(bytes), bytes.byteLength, summary);
    }
    if (mime === "image/gif") verifyGif(new Uint8Array(bytes));
    if (mime === "video/mp4" || mime === "video/webm")
      await (
        await import("./media-video.server")
      ).verifyVideoContainer(new Uint8Array(bytes), mime);
    if (isRasterMime(mime))
      await (await import("./media-raster.server")).verifyRaster(new Uint8Array(bytes));
    await staff(actor);
    const current = await getJob(actor, id);
    if (
      current.lease !== lease ||
      current.state !== "processing" ||
      Date.parse(current.lease_until ?? "") <= Date.now()
    )
      throw new Error("Upload lease lost.");
    const sha = await digest(bytes);
    if (j.expected_sha256 && j.expected_sha256 !== sha)
      throw new Error("Output does not match its immutable lineage checksum.");
    const derivativeHash =
      /^Derivative [a-f0-9-]{36} (?:crop|contain) [0-9]+x[0-9]+ ([a-f0-9]{64})\.webp$/.exec(
        j.name,
      )?.[1];
    const importHash = /^Import [a-f0-9]{64} ([a-f0-9]{64})\.(?:jpg|png|webp)$/.exec(j.name)?.[1];
    if ((derivativeHash && sha !== derivativeHash) || (importHash && sha !== importHash))
      throw new Error("Generated file does not match its requested checksum.");
    const path = mediaPath(sha, mime);
    await published.upload(path, bytes, {
      contentType: mime,
      upsert: false,
      cacheControl: "31536000",
    });
    const { data: storedInfo, error: storedInfoError } = await published.info(path);
    if (storedInfoError || !storedInfo || storedInfo.size !== j.bytes)
      throw new Error("Public asset size verification failed.");
    await verifyPublicBytes({ path, mime, bytes: j.bytes, sha256: sha });
    const parameters = { p_actor: actor, p_job: id, p_lease: lease, p_sha: sha, p_path: path };
    const { data, error } = modelReceipt
      ? await db.rpc("finish_store_media_upload_v2", { ...parameters, p_inspection: modelReceipt })
      : await db.rpc("finish_store_media_upload", parameters);
    check(error);
    if (!data) throw new Error("Media receipt missing.");
    if (modelReceipt && canonicalJson(readGlbReceipt(data)) !== canonicalJson(modelReceipt))
      throw new Error("Model receipt read-back differs from the verified upload.");
    await staging.remove([stagedPath]).catch(() => undefined);
    return { asset: asset(data), replayed: false };
  } catch (e) {
    await db
      .from("store_media_uploads")
      .update({
        state: "failed",
        failure: e instanceof Error ? e.message.slice(0, 300) : "Processing failed",
        lease: null,
        lease_until: null,
      })
      .eq("id", id)
      .eq("actor", actor)
      .eq("lease", lease);
    throw e;
  }
}
export async function cancelMediaUpload(actor: string, id: string) {
  await staff(actor);
  const { data, error } = await db
    .from("store_media_uploads")
    .update({ state: "cancelled", failure: null })
    .eq("id", id)
    .eq("actor", actor)
    .in("state", ["pending", "failed"])
    .select("id")
    .maybeSingle();
  check(error);
  if (!data) throw new Error("Only pending or failed uploads can be cancelled.");
  await staging.remove([actor + "/" + id]);
  return { id, state: "cancelled" as const };
}
export async function listMediaAssets(actor: string, input: unknown) {
  await staff(actor);
  const d = mediaListSchema.parse(input);
  let q = db
    .from("store_media_assets")
    .select("*")
    .eq("archived", d.archived)
    .order("created_at", { ascending: false })
    .order("id")
    .range(d.offset, d.offset + 50);
  if (d.search) q = q.ilike("name", "%" + d.search.replace(/_/g, "\\_") + "%");
  if (d.folder !== undefined) q = q.eq("folder", d.folder);
  if (d.mime) q = q.eq("mime", d.mime);
  const { data, error } = await q;
  check(error);
  const rows = data ?? [];
  return {
    items: rows.slice(0, 50).map(asset),
    nextOffset: rows.length > 50 ? d.offset + 50 : null,
  };
}
export async function editMediaAsset(actor: string, input: unknown) {
  await staff(actor);
  const d = mediaEditSchema.parse(input);
  const { data, error } = await db
    .from("store_media_assets")
    .update({
      name: d.name,
      folder: d.folder,
      alt: d.alt,
      focal_x: d.focalX,
      focal_y: d.focalY,
      archived: d.archived,
      version: d.expected + 1,
    })
    .eq("id", d.id)
    .eq("version", d.expected)
    .select("*")
    .maybeSingle();
  check(error);
  if (!data) {
    const current = await getAsset(d.id);
    if (
      current.version === d.expected + 1 &&
      current.name === d.name &&
      current.folder === d.folder &&
      current.alt === d.alt &&
      Number(current.focal_x) === d.focalX &&
      Number(current.focal_y) === d.focalY &&
      current.archived === d.archived
    )
      return current;
    throw new Error("Media changed. Refresh before editing.");
  }
  return asset(data);
}
// Physical removal deliberately unavailable until all legacy and historical references are indexed.

export async function listMediaJobs(actor: string, input: unknown) {
  await staff(actor);
  const d = mediaJobsListSchema.parse(input);
  const { data, error } = await db
    .from("store_media_uploads")
    .select("id,name,mime,bytes,state,attempts,failure,asset_id,created_at,expires_at,origin_kind")
    .eq("actor", actor)
    .order("created_at", { ascending: false })
    .order("id")
    .range(d.offset, d.offset + 50);
  check(error);
  const rows = data ?? [];
  return {
    items: rows.slice(0, 50) as Array<
      MediaJob & {
        name: string;
        mime: MediaMime;
        bytes: number;
        created_at: string;
        origin_kind: MediaOrigin["origin_kind"];
      }
    >,
    nextOffset: rows.length > 50 ? d.offset + 50 : null,
  };
}
/** A derived file is a new immutable asset, not an edit of the original.
 * Content-addressed request identity is bound to actor and exact output bytes.
 */
export async function createMediaDerivative(actor: string, input: unknown) {
  await staff(actor);
  const d = mediaTransformSchema.parse(input);
  const source = await readVerifiedMediaAsset(actor, d.id);
  if (!isRasterMime(source.mime)) throw new Error("Choose a static JPEG, PNG or WebP asset.");
  const { data: blob, error } = await published.download(source.path);
  if (error || !blob || blob.size !== source.bytes)
    throw new Error("Source artwork read-back failed.");
  const raw = await blob.arrayBuffer();
  if ((await digest(raw)) !== source.sha256) throw new Error("Source artwork changed.");
  const output = await (
    await import("./media-raster.server")
  ).transformRaster(new Uint8Array(raw), d);
  const bytes = Uint8Array.from(output.bytes).buffer;
  if (bytes.byteLength > MEDIA_MAX) throw new Error("Derived artwork exceeds the storage limit.");
  const sha = await digest(bytes);
  const key = await digest(
    new TextEncoder().encode(
      JSON.stringify([
        "lineage-v1",
        actor,
        source.id,
        source.sha256,
        d.width,
        d.height,
        d.mode,
        d.focalX,
        d.focalY,
        sha,
      ]),
    ).buffer,
  );
  const id =
    key.slice(0, 8) +
    "-" +
    key.slice(8, 12) +
    "-4" +
    key.slice(13, 16) +
    "-8" +
    key.slice(17, 20) +
    "-" +
    key.slice(20, 32);
  const name =
    "Derivative " + source.id + " " + d.mode + " " + d.width + "x" + d.height + " " + sha + ".webp";
  const job = await ensureJob(
    actor,
    {
      requestId: id,
      name,
      folder: "derivatives",
      mime: "image/webp",
      bytes: bytes.byteLength,
      publicLicensed: true,
    },
    {
      ...uploadOrigin,
      origin_kind: "derivative",
      origin_source_id: source.id,
      origin_source_sha: source.sha256,
      origin_transform: {
        mode: d.mode,
        width: d.width,
        height: d.height,
        focalX: d.focalX,
        focalY: d.focalY,
      },
      expected_sha256: sha,
      output_width: output.width,
      output_height: output.height,
    },
  );
  if (job.state === "ready" && job.asset_id) {
    const existing = await readVerifiedMediaAsset(actor, job.asset_id, false);
    if (existing.sha256 !== sha)
      throw new Error("Derivative receipt does not match generated bytes.");
    return {
      asset: existing,
      sourceId: source.id,
      sourceSha256: source.sha256,
      width: output.width,
      height: output.height,
      replayed: true,
    };
  }
  if (job.state === "cancelled" || job.attempts >= 3 || Date.parse(job.expires_at) <= Date.now())
    throw new Error("Derivative job is cancelled, expired or exhausted.");
  const path = actor + "/" + id;
  await staging.upload(path, bytes, {
    contentType: "image/webp",
    upsert: false,
    cacheControl: "0",
  });
  const { data: staged, error: readError } = await staging.download(path);
  if (
    readError ||
    !staged ||
    staged.size !== bytes.byteLength ||
    (await digest(await staged.arrayBuffer())) !== sha
  ) {
    const current = await getJob(actor, id);
    if (current.state !== "ready" || !current.asset_id)
      throw new Error("Derivative staging checksum mismatch.");
  }
  const result = await finalizeMediaUpload(actor, id);
  if (result.asset.sha256 !== sha) throw new Error("Derivative receipt checksum mismatch.");
  return {
    ...result,
    sourceId: source.id,
    sourceSha256: source.sha256,
    width: output.width,
    height: output.height,
  };
}
export async function importMediaArtwork(actor: string, input: unknown) {
  await staff(actor);
  const d = mediaImportSchema.parse(input);
  const source = await (
    await import("./media-import.server")
  ).fetchTrustedArtwork(d.url, process.env.SUPABASE_URL);
  const dimensions = await (await import("./media-raster.server")).verifyRaster(source.bytes);
  const bytes = Uint8Array.from(source.bytes).buffer,
    sha = await digest(bytes);
  const sourceKey = await digest(new TextEncoder().encode(source.url).buffer);
  const key = await digest(
    new TextEncoder().encode(JSON.stringify(["lineage-v1", actor, sourceKey, sha, d.folder]))
      .buffer,
  );
  const id =
    key.slice(0, 8) +
    "-" +
    key.slice(8, 12) +
    "-4" +
    key.slice(13, 16) +
    "-8" +
    key.slice(17, 20) +
    "-" +
    key.slice(20, 32);
  const name =
    "Import " + sourceKey + " " + sha + "." + mediaPath(sha, source.mime).split(".").pop();
  const job = await ensureJob(
    actor,
    {
      requestId: id,
      name,
      folder: d.folder,
      mime: source.mime,
      bytes: bytes.byteLength,
      publicLicensed: true,
    },
    {
      ...uploadOrigin,
      origin_kind: "import",
      origin_source_sha: sha,
      origin_url: source.url,
      expected_sha256: sha,
      output_width: dimensions.width,
      output_height: dimensions.height,
    },
  );
  if (job.state === "ready" && job.asset_id) {
    const existing = await readVerifiedMediaAsset(actor, job.asset_id, false);
    if (existing.sha256 !== sha) throw new Error("Import receipt checksum mismatch.");
    return { asset: existing, sourceUrl: source.url, replayed: true };
  }
  if (job.state === "cancelled" || job.attempts >= 3 || Date.parse(job.expires_at) <= Date.now())
    throw new Error("Import job is cancelled, expired or exhausted.");
  const path = actor + "/" + id;
  await staging.upload(path, bytes, { contentType: source.mime, upsert: false, cacheControl: "0" });
  const { data: staged, error } = await staging.download(path);
  if (
    error ||
    !staged ||
    staged.size !== bytes.byteLength ||
    (await digest(await staged.arrayBuffer())) !== sha
  ) {
    const current = await getJob(actor, id);
    if (current.state !== "ready" || !current.asset_id)
      throw new Error("Import staging checksum mismatch.");
  }
  const result = await finalizeMediaUpload(actor, id);
  if (result.asset.sha256 !== sha) throw new Error("Import receipt checksum mismatch.");
  return { ...result, sourceUrl: source.url };
}

/** Ready-job receipts record immutable source and output lineage; unknown legacy
 * jobs are labeled as such, never reconstructed from editable asset names. */
export async function getMediaLineage(actor: string, id: string) {
  await staff(actor);
  const a = await getAsset(id);
  const { data, error } = await db
    .from("store_media_uploads")
    .select("id,created_at,asset_id," + originColumns)
    .eq("asset_id", a.id)
    .eq("state", "ready")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(101);
  check(error);
  const rows = (data ?? []) as unknown as Array<
    MediaOrigin & { id: string; created_at: string; asset_id: string }
  >;
  return {
    assetId: a.id,
    sha256: a.sha256,
    receipts: rows
      .slice(0, 100)
      .map((row) => ({ jobId: row.id, createdAt: row.created_at, ...getOrigin(row) })),
    truncated: rows.length > 100,
  };
}
