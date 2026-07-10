/**
 * Pure, testable avatar export encoder.
 * Guarantees a 512×512 square output in WebP (preferred) or JPEG (fallback).
 */
export const AVATAR_OUT_SIZE = 512;

export type AvatarMime = "image/webp" | "image/jpeg";

export type EncodedAvatar = {
  blob: Blob;
  mime: AvatarMime;
  size: number; // always AVATAR_OUT_SIZE
};

/**
 * Encode the supplied canvas as a square avatar Blob.
 * Throws if the canvas isn't AVATAR_OUT_SIZE × AVATAR_OUT_SIZE (defensive: the
 * caller is expected to draw into a canvas sized exactly 512×512).
 */
export async function encodeAvatarBlob(
  canvas: HTMLCanvasElement,
  quality = 0.9,
): Promise<EncodedAvatar> {
  if (canvas.width !== AVATAR_OUT_SIZE || canvas.height !== AVATAR_OUT_SIZE) {
    throw new Error(
      `Avatar canvas must be ${AVATAR_OUT_SIZE}x${AVATAR_OUT_SIZE}, got ${canvas.width}x${canvas.height}`,
    );
  }
  const encode = (type: AvatarMime): Promise<Blob | null> =>
    new Promise((res) => canvas.toBlob((b) => res(b), type, quality));

  let blob = await encode("image/webp");
  let mime: AvatarMime = "image/webp";
  if (!blob) {
    blob = await encode("image/jpeg");
    mime = "image/jpeg";
  }
  if (!blob) throw new Error("Canvas toBlob returned null for both webp and jpeg");
  return { blob, mime, size: AVATAR_OUT_SIZE };
}
