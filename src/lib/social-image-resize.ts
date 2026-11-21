/**
 * Original local thumbnail transforms for owner-supplied social preview assets.
 * The exported JPEG keeps the full uploaded artwork, with a dark matte if the
 * source shape differs; never cut text or logos to force an aspect ratio.
 */
import { SOCIAL_SIZES, type SocialSlot } from "@/lib/public-branding";

export type CropBox = { sx: number; sy: number; sw: number; sh: number };
export type FitBox = { dx: number; dy: number; dw: number; dh: number };

// Retained for historical crop tests; new publications use socialFitBox.
export function socialCropBox(inputWidth: number, inputHeight: number, slot: SocialSlot): CropBox {
  if (
    !Number.isFinite(inputWidth) ||
    !Number.isFinite(inputHeight) ||
    inputWidth <= 0 ||
    inputHeight <= 0
  )
    throw new Error("Invalid image dimensions");
  const target = SOCIAL_SIZES[slot];
  const aspect = target.width / target.height;
  const sourceAspect = inputWidth / inputHeight;
  if (sourceAspect >= aspect) {
    const sw = inputHeight * aspect;
    return { sx: (inputWidth - sw) / 2, sy: 0, sw, sh: inputHeight };
  }
  const sh = inputWidth / aspect;
  return { sx: 0, sy: (inputHeight - sh) / 2, sw: inputWidth, sh };
}

/** Letterbox rather than crop: preserve the complete photo/artwork. */
export function socialFitBox(inputWidth: number, inputHeight: number, slot: SocialSlot): FitBox {
  if (
    !Number.isFinite(inputWidth) ||
    !Number.isFinite(inputHeight) ||
    inputWidth <= 0 ||
    inputHeight <= 0
  )
    throw new Error("Invalid image dimensions");
  const target = SOCIAL_SIZES[slot];
  const scale = Math.min(target.width / inputWidth, target.height / inputHeight);
  const dw = inputWidth * scale;
  const dh = inputHeight * scale;
  return { dx: (target.width - dw) / 2, dy: (target.height - dh) / 2, dw, dh };
}

export async function prepareSocialImage(file: File, slot: SocialSlot): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Use a JPEG, PNG or WebP image.");
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error("Source image must be under 12 MB.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const node = new Image();
      node.onload = () => resolve(node);
      node.onerror = () => reject(new Error("Image cannot be decoded."));
      node.src = objectUrl;
    });
    const target = SOCIAL_SIZES[slot];
    if (image.naturalWidth < target.width / 2 || image.naturalHeight < target.height / 2) {
      throw new Error("Image is too small for a sharp social preview.");
    }
    const { dx, dy, dw, dh } = socialFitBox(image.naturalWidth, image.naturalHeight, slot);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The browser image editor is unavailable.");
    context.fillStyle = "#0a0f0d";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, image.naturalWidth, image.naturalHeight, dx, dy, dw, dh);

    // WhatsApp's documented guidance uses a <600 KB link image. Favor quality
    // when possible; reduce it only until the image is within that target.
    for (const quality of [0.88, 0.82, 0.76, 0.7, 0.64]) {
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) => (value ? resolve(value) : reject(new Error("Could not encode image"))),
          "image/jpeg",
          quality,
        ),
      );
      if (blob.size < 600_000) return blob;
    }
    throw new Error("Link preview exceeds 600 KB; use a simpler or less detailed image.");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
