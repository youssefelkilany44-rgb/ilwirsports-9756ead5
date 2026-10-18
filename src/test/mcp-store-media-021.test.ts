// 021 T041 / FR-025 — set_video, set_spin and set_primary_media are validated together and written only on
// the preview/confirm protocol. The contract is pure (schemas), and the protocol path is source-checked to
// prove it never fetches or uploads. The photo-row actions are a separate, still-open gap (see evidence).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MEDIA_SPIN_MAX_FRAMES,
  mediaPatchFor,
  mediaPrimaryInputSchema,
  mediaSpinFramesSchema,
  mediaVideoInputSchema,
} from "@/lib/store-media-input";

const ROOT = join(__dirname, "..", "..");
const TOOL_SRC = readFileSync(join(ROOT, "src/lib/mcp/tools/store-manage-product-media.ts"), "utf8");
const PROTOCOL_SRC = TOOL_SRC.slice(TOOL_SRC.indexOf("async function mediaProtocol("));

describe("021 T041 media contract", () => {
  it("video requires an https url and a positive aspect", () => {
    expect(mediaVideoInputSchema.safeParse({ url: "https://cdn.example.com/a.mp4", aspect: 16 / 9 }).success).toBe(true);
    expect(mediaVideoInputSchema.safeParse({ url: "http://cdn.example.com/a.mp4", aspect: 1 }).success).toBe(false);
    expect(mediaVideoInputSchema.safeParse({ url: "https://cdn.example.com/a.mp4", aspect: 0 }).success).toBe(false);
  });

  it("video poster is optional https and height is an integer", () => {
    expect(
      mediaVideoInputSchema.safeParse({ url: "https://cdn.example.com/a.mp4", poster_url: null, aspect: 1, height: 1080 }).success,
    ).toBe(true);
    expect(
      mediaVideoInputSchema.safeParse({ url: "https://cdn.example.com/a.mp4", poster_url: "http://x.test/p.jpg", aspect: 1 }).success,
    ).toBe(false);
    expect(mediaVideoInputSchema.safeParse({ url: "https://cdn.example.com/a.mp4", aspect: 1, height: 10.5 }).success).toBe(false);
  });

  it("spin accepts 1..72 https frames and refuses 73 frames, not truncating them", () => {
    const frame = (n: number) => `https://cdn.example.com/f${n}.jpg`;
    expect(mediaSpinFramesSchema.safeParse(Array.from({ length: 72 }, (_, i) => frame(i))).success).toBe(true);
    expect(MEDIA_SPIN_MAX_FRAMES).toBe(72);
    expect(mediaSpinFramesSchema.safeParse(Array.from({ length: 73 }, (_, i) => frame(i))).success).toBe(false);
    expect(mediaSpinFramesSchema.safeParse([]).success).toBe(false);
    expect(mediaSpinFramesSchema.safeParse(["http://cdn.example.com/f.jpg"]).success).toBe(false);
  });

  it("primary_media accepts only the database values image and video, so spin is refused", () => {
    expect(mediaPrimaryInputSchema.safeParse("image").success).toBe(true);
    expect(mediaPrimaryInputSchema.safeParse("video").success).toBe(true);
    expect(mediaPrimaryInputSchema.safeParse("spin").success).toBe(false);
  });

  it("maps each protocol action to exactly its product columns, and nothing else", () => {
    expect(
      mediaPatchFor("set_video", { video: { url: "https://cdn.example.com/a.mp4", aspect: 1, poster_url: null } }),
    ).toEqual({ video_url: "https://cdn.example.com/a.mp4", video_poster_url: null, video_aspect: 1, video_height: null });
    expect(mediaPatchFor("set_spin", { spin_frames: ["https://cdn.example.com/f0.jpg"] })).toEqual({
      spin_frames: ["https://cdn.example.com/f0.jpg"],
    });
    expect(mediaPatchFor("set_primary_media", { primary_media: "video" })).toEqual({ primary_media: "video" });
    // A protocol action without its own field is refused by returning null, never a partial patch.
    expect(mediaPatchFor("set_video", {})).toBeNull();
  });
});

describe("021 T041 protocol path", () => {
  it("writes only through preview and confirm", () => {
    expect(PROTOCOL_SRC).toContain("previewMutation(");
    expect(PROTOCOL_SRC).toContain("confirmMutation(");
  });

  it("never fetches, imports or re-hosts an image on the protocol path", () => {
    expect(PROTOCOL_SRC).not.toContain("fetch(");
    expect(PROTOCOL_SRC).not.toContain("brandImageAssetForStore");
    expect(PROTOCOL_SRC).not.toContain("logAdminMutation");
  });

  it("requires the preview's diff_hash before a confirmed write", () => {
    expect(PROTOCOL_SRC).toContain("diff_hash_required");
  });

  it("refuses a video primary when the product has no video", () => {
    expect(PROTOCOL_SRC).toContain("video_required");
  });
});
