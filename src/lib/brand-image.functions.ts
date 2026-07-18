/**
 * brand-image.functions.ts — ILWIR brand transform for imported product images.
 *
 * Pipeline (Cloudflare Workers compatible, via @cf-wasm/photon):
 *   1. fetch source bytes (≤8MB cap)
 *   2. decode, resize-fit to 1200 longest edge
 *   3. obsidian padding (cohesive catalog background)
 *   4. thin gold inner frame
 *   5. optional logo watermark (bottom-right) from active branding_assets
 *   6. encode as JPEG q=84, upload to store-assets
 *
 * Returns BOTH the plain rehosted URL and the branded URL so the admin can
 * switch which the storefront uses (via the existing image reorder UI).
 * Every step is fail-soft: if branding fails, the plain re-hosted image still
 * gets returned and the import never blanks.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertSafeUrl, SsrfBlockedError } from "@/lib/ssrf-guard.server";
import { reportServerError } from "@/lib/error-reporter.server";
import {
  PhotonImage,
  Rgba,
  SamplingFilter,
  resize,
  padding_uniform,
  watermark,
} from "@cf-wasm/photon";

const STAFF = ["admin", "store_manager"] as const;
async function assertStoreStaff(userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((row) => row.role);
  if (!roles.some((r) => (STAFF as readonly string[]).includes(r))) {
    throw new Error("Staff access required");
  }
}

const MAX_BYTES = 8 * 1024 * 1024;
const TARGET_LONGEST = 1200; // px
const OBSIDIAN: [number, number, number, number] = [10, 15, 13, 255]; // #0a0f0d
const GOLD: [number, number, number, number] = [212, 175, 55, 255]; // #d4af37
const PADDING_OBSIDIAN = 90;
const GOLD_FRAME = 3;

async function fetchImageBytes(url: string): Promise<Uint8Array> {
  await assertSafeUrl(url);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: "image/*", "User-Agent": "ILWIRBot/1.0" },
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`source ${res.status}`);
    const ct = res.headers.get("content-type") || "";
    if (!ct.startsWith("image/")) throw new Error("not an image");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) throw new Error("image too large");
    return buf;
  } finally {
    clearTimeout(t);
  }
}

async function getWatermarkImage(): Promise<PhotonImage | null> {
  try {
    const { data: row } = await supabaseAdmin
      .from("branding_assets")
      .select("master_icon_path")
      .eq("active", true)
      .maybeSingle();
    const path = row?.master_icon_path;
    if (!path) return null;
    const { data: pub } = supabaseAdmin.storage.from("branding").getPublicUrl(path);
    const bytes = await fetchImageBytes(pub.publicUrl);
    return PhotonImage.new_from_byteslice(bytes);
  } catch {
    return null;
  }
}

function fitDims(w: number, h: number, longest: number): { w: number; h: number } {
  const r = Math.min(1, longest / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * r)), h: Math.max(1, Math.round(h * r)) };
}

function safeFree(image: PhotonImage | null) {
  try {
    image?.free();
  } catch {
    return;
  }
}

async function uploadJpeg(
  bytes: Uint8Array,
  suffix: string,
): Promise<{ publicUrl: string; path: string }> {
  const path = `products/${suffix}-${crypto.randomUUID()}.jpg`;
  const { error } = await supabaseAdmin.storage
    .from("store-assets")
    .upload(path, bytes, { contentType: "image/jpeg", upsert: false });
  if (error) throw new Error(error.message);
  const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
  return { publicUrl: pub.publicUrl, path };
}

const BrandInput = z.object({ url: z.string().url() });

export async function brandImageAssetForStore(url: string) {
  const data = { url };
  // 1. download
  let srcBytes: Uint8Array;
  try {
    srcBytes = await fetchImageBytes(data.url);
  } catch (e: unknown) {
    if (e instanceof SsrfBlockedError) {
      throw new Error("That image URL could not be safely fetched from this hosting region.");
    }
    throw new Error(`source fetch failed: ${e instanceof Error ? e.message : "unknown"}`);
  }

  // 2. always rehost plain copy first (this is the safety net)
  const plain = await uploadJpeg(srcBytes, "imported");

  // 3. brand transform — fail-soft, keep plain on any failure
  let branded: { publicUrl: string; path: string } | null = null;
  let img: PhotonImage | null = null;
  let resized: PhotonImage | null = null;
  let padded: PhotonImage | null = null;
  let framed: PhotonImage | null = null;
  let wm: PhotonImage | null = null;
  try {
    img = PhotonImage.new_from_byteslice(srcBytes);
    const w = img.get_width();
    const h = img.get_height();
    const fit = fitDims(w, h, TARGET_LONGEST);
    resized = resize(img, fit.w, fit.h, SamplingFilter.Lanczos3);
    const obsidian = new Rgba(OBSIDIAN[0], OBSIDIAN[1], OBSIDIAN[2], OBSIDIAN[3]);
    padded = padding_uniform(resized, PADDING_OBSIDIAN, obsidian);
    const gold = new Rgba(GOLD[0], GOLD[1], GOLD[2], GOLD[3]);
    framed = padding_uniform(padded, GOLD_FRAME, gold);

    // 4. watermark (optional)
    wm = await getWatermarkImage();
    if (wm) {
      const wmW = wm.get_width();
      const wmH = wm.get_height();
      // size watermark to ~12% of frame width
      const targetWmW = Math.round(framed.get_width() * 0.12);
      const wmFit = fitDims(wmW, wmH, targetWmW);
      const wmSmall = resize(wm, wmFit.w, wmFit.h, SamplingFilter.Lanczos3);
      const x = BigInt(framed.get_width() - wmSmall.get_width() - 24);
      const y = BigInt(framed.get_height() - wmSmall.get_height() - 24);
      watermark(framed, wmSmall, x, y);
      wmSmall.free();
    }

    const out = framed.get_bytes_jpeg(84);
    branded = await uploadJpeg(out, "branded");
  } catch (e) {
    void reportServerError({
      source: "store-brand-image-transform",
      message: e instanceof Error ? e.message : "Unknown image transform failure",
      stack: e instanceof Error ? e.stack : null,
      context: { source_host: new URL(url).hostname },
    });
  } finally {
    safeFree(img);
    safeFree(resized);
    safeFree(padded);
    safeFree(framed);
    safeFree(wm);
  }

  return {
    plainUrl: plain.publicUrl,
    plainPath: plain.path,
    brandedUrl: branded?.publicUrl ?? null,
    brandedPath: branded?.path ?? null,
  };
}

export const brandImageForStore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => BrandInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertStoreStaff((context as { userId: string }).userId);
    return brandImageAssetForStore(data.url);
  });
