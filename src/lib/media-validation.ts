// Lightweight client-side validation + metadata probing for captured media.

export const MAX_PHOTO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_VIDEO_DURATION_S = 180; // 3 min

// MIME prefixes / specific codecs we accept. Anything else → reject early.
const ACCEPTED_IMAGE = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/gif",
];
/** Content type for an image upload when the browser reports none (some HEIC files). */
export function imageContentType(file: File): string {
  if (file.type) return file.type;
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();
  return ({ png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" } as Record<string, string>)[ext] ?? "image/jpeg";
}

const ACCEPTED_VIDEO_HINT = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
  "video/mpeg",
];

export type MediaMeta = {
  duration?: number; // seconds, videos only
  width?: number;
  height?: number;
  thumbnailUrl?: string; // object URL, caller must revoke
};

export type ValidationResult =
  | { ok: true; kind: "photo" | "video"; meta?: MediaMeta }
  | { ok: false; reason: string; code: "size" | "type" | "codec" | "duration" | "decode" };

function canBrowserPlay(mime: string): boolean {
  if (typeof document === "undefined") return true;
  const v = document.createElement("video");
  const can = v.canPlayType(mime);
  return can === "probably" || can === "maybe";
}

/** Generate a 1-frame thumbnail + duration for a video file. */
async function probeVideo(file: File): Promise<MediaMeta> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;

    const cleanup = () => URL.revokeObjectURL(url);
    const fail = (msg: string) => {
      cleanup();
      reject(new Error(msg));
    };

    video.onloadedmetadata = () => {
      const duration = isFinite(video.duration) ? video.duration : 0;
      const width = video.videoWidth;
      const height = video.videoHeight;
      // Seek to a representative frame
      try {
        video.currentTime = Math.min(0.1, Math.max(0, duration / 10));
      } catch {
        resolve({ duration, width, height });
        cleanup();
      }
      video.onseeked = () => {
        try {
          const canvas = document.createElement("canvas");
          const max = 320;
          const ratio = width && height ? width / height : 16 / 9;
          canvas.width = max;
          canvas.height = Math.round(max / ratio);
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            cleanup();
            return resolve({ duration, width, height });
          }
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(
            (blob) => {
              cleanup();
              const thumbnailUrl = blob ? URL.createObjectURL(blob) : undefined;
              resolve({ duration, width, height, thumbnailUrl });
            },
            "image/jpeg",
            0.7,
          );
        } catch {
          cleanup();
          resolve({ duration, width, height });
        }
      };
    };
    video.onerror = () => fail("Unable to decode video");
    // Safety timeout
    setTimeout(() => fail("Video metadata timed out"), 8000);
  });
}

export async function validateMedia(file: File): Promise<ValidationResult> {
  const type = file.type || "";
  const isImage = type.startsWith("image/");
  const isVideo = type.startsWith("video/");

  if (!isImage && !isVideo) {
    return { ok: false, code: "type", reason: `Unsupported file type: ${type || "unknown"}` };
  }

  if (isImage) {
    if (!ACCEPTED_IMAGE.includes(type) && type !== "image/*") {
      return { ok: false, code: "type", reason: `Photo format not supported (${type})` };
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return {
        ok: false,
        code: "size",
        reason: `Photo is too large (${(file.size / 1024 / 1024).toFixed(1)} MB · max ${MAX_PHOTO_BYTES / 1024 / 1024} MB)`,
      };
    }
    return { ok: true, kind: "photo" };
  }

  // Video path
  if (file.size > MAX_VIDEO_BYTES) {
    return {
      ok: false,
      code: "size",
      reason: `Video is too large (${(file.size / 1024 / 1024).toFixed(1)} MB · max ${MAX_VIDEO_BYTES / 1024 / 1024} MB)`,
    };
  }
  // Loose mime allow-list (mobile may report "video/*" or browser-specific)
  if (
    type &&
    !ACCEPTED_VIDEO_HINT.some((m) => type === m || type.startsWith(m.split("/")[0] + "/"))
  ) {
    // still allow video/*; only reject totally unknown
  }
  if (type && !canBrowserPlay(type)) {
    return {
      ok: false,
      code: "codec",
      reason: `This video codec isn't supported by your browser (${type})`,
    };
  }
  try {
    const meta = await probeVideo(file);
    if (meta.duration && meta.duration > MAX_VIDEO_DURATION_S) {
      if (meta.thumbnailUrl) URL.revokeObjectURL(meta.thumbnailUrl);
      return {
        ok: false,
        code: "duration",
        reason: `Video too long (${Math.round(meta.duration)}s · max ${MAX_VIDEO_DURATION_S}s)`,
      };
    }
    return { ok: true, kind: "video", meta };
  } catch (e) {
    return { ok: false, code: "decode", reason: (e as Error).message || "Could not read video" };
  }
}

export function formatDuration(seconds?: number): string {
  if (!seconds || !isFinite(seconds)) return "";
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}
