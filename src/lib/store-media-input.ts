import { z } from "zod";
import { safeThemeMedia } from "@/lib/store/homepage-theme";

/**
 * 021 T041 / FR-025 — validated media inputs for the MCP store tool. Pure (no server clients) so the
 * contract can be tested directly. Every URL must be https; nothing here fetches or uploads, so a preview
 * can never reach the network (redirect and SSRF exposure belongs to the separate import path).
 */
const httpsUrl = z
  .string()
  .url()
  .max(2048)
  .refine((u) => /^https:\/\//i.test(u), { message: "must be an https:// URL" });

export const MEDIA_SPIN_MAX_FRAMES = 72;

/** `video` is written to the existing product video columns. Aspect is strictly positive. */
export const mediaVideoInputSchema = z
  .object({
    url: httpsUrl,
    poster_url: httpsUrl.nullable().optional(),
    aspect: z.number().positive().max(10),
    height: z.number().int().positive().max(8192).nullable().optional(),
  })
  .strict();

/** 1..72 https frame URLs. A longer list is refused, never truncated. */
export const mediaSpinFramesSchema = z.array(httpsUrl).min(1).max(MEDIA_SPIN_MAX_FRAMES);

/**
 * `primary_media` is a database CHECK: only 'image' or 'video'. A 'spin' primary is refused here because
 * widening that constraint would be a schema decision for the owner, not a tool choice.
 */
export const mediaPrimaryInputSchema = z.enum(["image", "video"]);

export const mediaArtworkInputSchema = httpsUrl.refine((url) => safeThemeMedia(url) !== null, "Use public licensed artwork").nullable();
export const MEDIA_PROTOCOL_ACTIONS = ["set_video", "set_spin", "set_primary_media", "set_grid_thumbnail", "set_video_poster"] as const;

/** Product column patch for a protocol media action. Validation already happened above. */
export function mediaPatchFor(action: (typeof MEDIA_PROTOCOL_ACTIONS)[number], input: {
  video?: z.infer<typeof mediaVideoInputSchema>;
  spin_frames?: string[];
  primary_media?: "image" | "video";
  artwork_url?: string | null;
}): Record<string, unknown> | null {
  if (action === "set_grid_thumbnail" || action === "set_video_poster") {
    if (input.artwork_url === undefined) return null;
    return { [action === "set_grid_thumbnail" ? "thumb_url" : "video_poster_url"]: input.artwork_url };
  }
  if (action === "set_video") {
    if (!input.video) return null;
    return {
      video_url: input.video.url,
      ...(input.video.poster_url !== undefined ? { video_poster_url: input.video.poster_url } : {}),
      video_aspect: input.video.aspect,
      video_height: input.video.height ?? null,
    };
  }
  if (action === "set_spin") {
    if (!input.spin_frames) return null;
    return { spin_frames: input.spin_frames };
  }
  if (!input.primary_media) return null;
  return { primary_media: input.primary_media };
}
