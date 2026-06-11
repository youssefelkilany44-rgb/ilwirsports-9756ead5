// Client-side image resize/compression. Keeps SVGs untouched.
// Returns a new File (or the original if compression is unnecessary / unsupported).

export const DEFAULT_MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB

export class ImageTooLargeError extends Error {
  readonly fileSize: number;
  readonly maxBytes: number;
  constructor(fileSize: number, maxBytes: number) {
    super(
      `Image is too large. Max size: ${Math.round(maxBytes / (1024 * 1024))}MB. Please choose a smaller image.`,
    );
    this.name = "ImageTooLargeError";
    this.fileSize = fileSize;
    this.maxBytes = maxBytes;
  }
}

export class ImageCompressionFailedError extends Error {
  readonly cause?: unknown;
  readonly file: File;
  constructor(file: File, cause?: unknown) {
    super("Image compression failed");
    this.name = "ImageCompressionFailedError";
    this.cause = cause;
    this.file = file;
  }
}

function notifyError(message: string, file: File, err: unknown) {
  if (typeof window === "undefined") return;
  void import("sonner")
    .then(({ toast }) => toast.error(message))
    .catch(() => {});
  void import("@/lib/error-reporter")
    .then(({ reportClientError }) =>
      reportClientError({
        source: "image-compression",
        message: err instanceof Error ? err.message : String(err),
        stack: err instanceof Error ? err.stack ?? null : null,
        context: { fileName: file.name, fileSize: file.size, fileType: file.type },
      }),
    )
    .catch(() => {});
}

/**
 * Fallback path for callers when compression fails: upload the original file
 * as-is (after the user confirms). Skips browser-based processing entirely.
 */
export function uploadWithoutCompression(file: File): File {
  return file;
}

export type CompressOptions = {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0..1
  mimeType?: "image/webp" | "image/jpeg" | "image/png";
};

export async function compressImage(
  file: File,
  opts: CompressOptions = {},
): Promise<File> {
  // Don't touch vector or tiny files.
  if (file.type === "image/svg+xml") return file;
  if (!file.type.startsWith("image/")) return file;
  if (file.size < 80 * 1024) return file; // <80kb already fine

  const {
    maxWidth = 1600,
    maxHeight = 1600,
    quality = 0.82,
    mimeType = "image/webp",
  } = opts;

  try {
    const bitmap = await loadBitmap(file);
    const { width, height } = fit(bitmap.width, bitmap.height, maxWidth, maxHeight);

    if (width === bitmap.width && height === bitmap.height && file.size < 400 * 1024) {
      return file;
    }

    const canvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement("canvas"), { width, height });
    const ctx = (canvas as HTMLCanvasElement).getContext("2d") as CanvasRenderingContext2D | null;
    if (!ctx) return file;
    ctx.drawImage(bitmap as CanvasImageSource, 0, 0, width, height);

    const blob: Blob | null =
      "convertToBlob" in canvas
        ? await (canvas as OffscreenCanvas).convertToBlob({ type: mimeType, quality })
        : await new Promise((res) =>
            (canvas as HTMLCanvasElement).toBlob(res, mimeType, quality),
          );

    if (!blob || blob.size >= file.size) return file;

    const ext = mimeType === "image/webp" ? "webp" : mimeType === "image/png" ? "png" : "jpg";
    const base = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${base}.${ext}`, { type: mimeType, lastModified: Date.now() });
  } catch (err) {
    // P0 (audit 7.2): canvas allocation can OOM on huge images (especially
    // iOS Safari). Surface a user-visible toast + report and RETHROW so the
    // caller's failed-state UI (e.g. media-upload error bubble) still fires
    // instead of silently uploading an oversized original.
    if (typeof window !== "undefined") {
      void import("sonner")
        .then(({ toast }) =>
          toast.error("Image too large or couldn't be processed"),
        )
        .catch(() => {});
      void import("@/lib/error-reporter")
        .then(({ reportClientError }) =>
          reportClientError({
            source: "image-compress",
            message: err instanceof Error ? err.message : String(err),
            stack: err instanceof Error ? err.stack ?? null : null,
            context: { fileName: file.name, fileSize: file.size, fileType: file.type },
          }),
        )
        .catch(() => {});
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // fall through
    }
  }
  return await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

function fit(w: number, h: number, maxW: number, maxH: number) {
  const r = Math.min(1, maxW / w, maxH / h);
  return { width: Math.round(w * r), height: Math.round(h * r) };
}
