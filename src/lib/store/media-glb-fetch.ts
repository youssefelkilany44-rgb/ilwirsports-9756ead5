import {
  GLB_LIMITS,
  GLB_STATIC_PROFILE,
  inspectStaticGlb,
  type GlbInspection,
  type GlbStaticSummary,
} from "./media-glb";

export type GlbViewerAsset = {
  publicUrl: string;
  sha256: string;
  bytes: number;
  inspection: unknown;
  name: string;
  alt?: string;
};
type VerifiedReceipt = {
  profile: typeof GLB_STATIC_PROFILE;
  sha256: string;
  mime: "model/gltf-binary";
  bytes: number;
  summary: GlbStaticSummary;
};
const summaryKeys = [
  "policyVersion",
  "nodeCount",
  "meshCount",
  "primitiveCount",
  "vertexCount",
  "triangleCount",
  "materialCount",
  "textureCount",
  "texturePixels",
  "geometryBytes",
  "worldBounds",
] as const;
function invalid(): never {
  throw new Error("This model does not have a supported verification receipt.");
}
function record(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || keys.some((key) => !Object.hasOwn(row, key)))
    invalid();
  return row;
}
function count(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)
    invalid();
  return value;
}
export function glbViewerReceipt(asset: GlbViewerAsset): VerifiedReceipt {
  const row = record(asset.inspection, ["profile", "sha256", "mime", "bytes", "summary"]);
  if (
    row.profile !== GLB_STATIC_PROFILE ||
    row.mime !== "model/gltf-binary" ||
    typeof asset.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/.test(asset.sha256) ||
    row.sha256 !== asset.sha256 ||
    row.bytes !== asset.bytes
  )
    invalid();
  count(asset.bytes, 32, GLB_LIMITS.bytes);
  const summary = record(row.summary, summaryKeys);
  if (summary.policyVersion !== 1) invalid();
  count(summary.nodeCount, 1, GLB_LIMITS.nodes);
  count(summary.meshCount, 1, GLB_LIMITS.meshes);
  count(summary.primitiveCount, 1, GLB_LIMITS.primitives);
  count(summary.vertexCount, 3, GLB_LIMITS.vertices);
  count(summary.triangleCount, 1, GLB_LIMITS.triangles);
  count(summary.materialCount, 0, GLB_LIMITS.materials);
  const textureCount = count(summary.textureCount, 0, GLB_LIMITS.textures);
  const texturePixels = count(summary.texturePixels, 0, GLB_LIMITS.texturePixels);
  if (textureCount > 0 && texturePixels === 0) invalid();
  count(summary.geometryBytes, 1, GLB_LIMITS.geometryBytes);
  const bounds = record(summary.worldBounds, ["min", "max"]);
  for (const key of ["min", "max"]) {
    const value = bounds[key];
    if (
      !Array.isArray(value) ||
      value.length !== 3 ||
      value.some(
        (n) => typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > GLB_LIMITS.coordinate,
      )
    )
      invalid();
  }
  const min = bounds.min as number[],
    max = bounds.max as number[];
  if (min.some((value, i) => value > max[i]) || min.every((value, i) => value === max[i]))
    invalid();
  return row as VerifiedReceipt;
}
export function glbViewerUrl(asset: GlbViewerAsset, configuredBase: string): string {
  glbViewerReceipt(asset);
  let base: URL, url: URL;
  try {
    base = new URL(configuredBase);
    url = new URL(asset.publicUrl);
  } catch {
    invalid();
  }
  const local =
    base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  if (
    (base.protocol !== "https:" && !local) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    base.pathname !== "/" ||
    url.origin !== base.origin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/storage/v1/object/public/store-assets/library/" + asset.sha256 + ".glb"
  )
    invalid();
  return url.href;
}
function aborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Model preview cancelled.", "AbortError");
}
function sameSummary(receipt: GlbStaticSummary, inspected: GlbInspection): boolean {
  const observed = { ...inspected.summary, texturePixels: inspected.headerTexturePixels };
  return summaryKeys.every((key) =>
    key === "worldBounds"
      ? ["min", "max"].every((side) => {
          const tuple = side as "min" | "max";
          return receipt.worldBounds[tuple].every(
            (value, i) => value === observed.worldBounds[tuple][i],
          );
        })
      : receipt[key] === observed[key],
  );
}
/** Exactly one configured public immutable object; no redirect, credentials or unbounded body. */
async function readInspectedGlb(
  asset: GlbViewerAsset,
  configuredBase: string,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; inspection: GlbInspection }> {
  const receipt = glbViewerReceipt(asset);
  const url = glbViewerUrl(asset, configuredBase);
  aborted(signal);
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
  aborted(signal);
  if (!response.ok || response.redirected || !response.body) {
    await response.body?.cancel();
    throw new Error("The model could not be read.");
  }
  const length = response.headers.get("content-length");
  if (length !== null && (!/^[0-9]+$/.test(length) || Number(length) > GLB_LIMITS.bytes)) {
    await response.body.cancel();
    throw new Error("The model exceeds the supported download size.");
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(receipt.bytes);
  let offset = 0;
  try {
    while (true) {
      aborted(signal);
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > bytes.byteLength)
        throw new Error("The model length changed.");
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    if (offset !== bytes.byteLength) throw new Error("The model is incomplete.");
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      /* The underlying aborted fetch is already closed. */
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
  aborted(signal);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  aborted(signal);
  const sha256 = Array.from(new Uint8Array(digest), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
  if (sha256 !== receipt.sha256) throw new Error("The model checksum does not match its receipt.");
  const inspection = inspectStaticGlb(bytes);
  if (!sameSummary(receipt.summary, inspection))
    throw new Error("The model no longer matches its inspection.");
  return { bytes, inspection };
}

/** Abortable transfer with a fixed deadline, independent of component behavior. */
export async function fetchInspectedGlb(
  asset: GlbViewerAsset,
  configuredBase: string,
  signal: AbortSignal,
): Promise<{ bytes: Uint8Array<ArrayBuffer>; inspection: GlbInspection }> {
  aborted(signal);
  const transfer = new AbortController();
  const cancel = () => transfer.abort();
  const timeout = setTimeout(cancel, 15_000);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    return await readInspectedGlb(asset, configuredBase, transfer.signal);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
  }
}
