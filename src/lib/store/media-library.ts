import { z } from "zod";
import type { GlbReceipt } from "./media-model-receipt";
import { artworkMime } from "./merchant-artwork";
export const MEDIA_MAX = 20 * 1024 * 1024;
export const mediaMimes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "application/pdf",
  "model/gltf-binary",
] as const;
// New model uploads require the live server/storage capability receipt.
export const publicUploadMimes = mediaMimes.filter(
  (m) => m !== "application/pdf" && m !== "model/gltf-binary",
);
export function supportedPublicUploadMimes(modelsAvailable: boolean): readonly MediaMime[] {
  return modelsAvailable ? [...publicUploadMimes, "model/gltf-binary"] : publicUploadMimes;
}
export type MediaMime = (typeof mediaMimes)[number];
const extensions: Record<MediaMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "application/pdf": "pdf",
  "model/gltf-binary": "glb",
};
export function detectMediaMime(b: Uint8Array): MediaMime | null {
  if (b.length < 12) return null;
  const image = artworkMime(b);
  if (image) return image as MediaMime;
  const a = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n));
  if (["GIF87a", "GIF89a"].includes(a(0, 6))) return "image/gif";
  if (
    a(4, 4) === "ftyp" &&
    ["isom", "iso2", "mp41", "mp42", "avc1", "M4V ", "dash"].includes(a(8, 4))
  )
    return "video/mp4";
  if (
    b[0] === 26 &&
    b[1] === 69 &&
    b[2] === 223 &&
    b[3] === 163 &&
    a(0, Math.min(b.length, 256)).includes("webm")
  )
    return "video/webm";
  if (a(0, 5) === "%PDF-") return "application/pdf";
  if (a(0, 4) === "glTF" && b.length >= 28) {
    const header = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (header.getUint32(4, true) === 2 && header.getUint32(8, true) === b.length)
      return "model/gltf-binary";
  }
  return null;
}
export function mediaPath(sha: string, mime: MediaMime) {
  if (!/^[a-f0-9]{64}$/.test(sha)) throw new Error("Invalid checksum");
  return "library/" + sha + "." + extensions[mime];
}
export const folderSchema = z
  .string()
  .max(120)
  .regex(/^(?:[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)?$/);
export const mediaCreateSchema = z
  .object({
    requestId: z.string().uuid(),
    name: z.string().trim().min(1).max(180),
    folder: folderSchema.default(""),
    mime: z.enum(mediaMimes),
    bytes: z.number().int().min(12).max(MEDIA_MAX),
    publicLicensed: z.literal(true),
  })
  .strict();
export const mediaJobSchema = z.object({ id: z.string().uuid() }).strict();
export const mediaListSchema = z
  .object({
    search: z
      .string()
      .trim()
      .max(100)
      .regex(/^[a-zA-Z0-9 ._-]*$/)
      .default(""),
    folder: folderSchema.optional(),
    mime: z.enum(mediaMimes).optional(),
    offset: z.number().int().min(0).max(10000).default(0),
    archived: z.boolean().default(false),
  })
  .strict();
export const mediaEditSchema = z
  .object({
    id: z.string().uuid(),
    expected: z.number().int().positive(),
    name: z.string().trim().min(1).max(180),
    folder: folderSchema,
    alt: z.string().max(300),
    focalX: z.number().min(0).max(1),
    focalY: z.number().min(0).max(1),
    archived: z.boolean(),
  })
  .strict();
export type MediaAsset = {
  id: string;
  sha256: string;
  path: string;
  mime: MediaMime;
  bytes: number;
  name: string;
  folder: string;
  alt: string;
  focal_x: number;
  focal_y: number;
  version: number;
  archived: boolean;
  publicUrl: string;
  inspection?: GlbReceipt | null;
};
export type MediaJob = {
  id: string;
  state: "pending" | "processing" | "ready" | "failed" | "cancelled";
  attempts: number;
  failure: string | null;
  asset_id: string | null;
  expires_at: string;
};

export const mediaJobsListSchema = z
  .object({ offset: z.number().int().min(0).max(10000).default(0) })
  .strict();
export const mediaImportSchema = z
  .object({
    url: z.string().trim().max(2048),
    folder: folderSchema.default("imports"),
    publicLicensed: z.literal(true),
  })
  .strict();
