/**
 * brand-image.server.ts — server-only image branding pipeline.
 *
 * Isolated from *.functions.ts because @cf-wasm/photon ships a `.wasm` ESM
 * import that Vite cannot bundle for the client graph. `.server.ts` files
 * are stripped from the client bundle, so photon lives here and is loaded
 * via dynamic import from the server function handler.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertSafeUrl, SsrfBlockedError } from "@/lib/ssrf-guard.server";
import { reportServerError } from "@/lib/error-reporter.server";
import {
  PhotonImage,
  Rgba,
  SamplingFilter,
  resize,
  crop,
  padding_uniform,
  watermark,
  initPhoton,
} from "@cf-wasm/photon/others";
import { squareCropBox, thumbSide } from "@/lib/image-crop";
// Spec 017 FR-017-11 (D-017). On Cloudflare Workers the old loader failed
// twice over: the `?url` import is a RELATIVE path ("/assets/…wasm" → fetch
// throws "Invalid URL"), and workerd forbids compiling wasm from bytes at
// runtime even with an absolute URL — only build-time imported modules run.
// Branding/thumbnails are therefore an ENHANCEMENT: every caller below keeps
// the plain upload when photon cannot start, so publishing never depends on
// it. The Workers path now loads `@cf-wasm/photon/workerd`, whose wasm import
// resolves through the CompiledWasm rule in wrangler.jsonc; Node/Vite keeps the
// emitted-asset fetch below.
// @ts-ignore - vite ?url query
import photonWasmUrl from "@cf-wasm/photon/photon.wasm?url";

let photonReady: Promise<void> | null = null;

/**
 * workerd reports this exact user agent; no browser or Node runtime does.
 * (Cloudflare Workers Web Standards reference.)
 */
function isWorkersRuntime(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

async function ensurePhoton(): Promise<void> {
  if (!photonReady) {
    photonReady = (async () => {
      if (isWorkersRuntime()) {
        // The workerd entry imports the wasm as a build-time module (the
        // CompiledWasm rule in wrangler.jsonc) and initialises it on import.
        // workerd refuses to compile wasm from bytes, and a `?url` asset is a
        // relative path it cannot fetch, so this is the only shape that works.
        await import("@cf-wasm/photon/workerd");
        return;
      }
      const base =
        (globalThis as { location?: { origin?: string } }).location?.origin ??
        process.env.PUBLIC_SITE_URL ??
        "https://ilwirsports.app";
      const res = await fetch(new URL(String(photonWasmUrl), base));
      if (!res.ok) throw new Error(`photon wasm fetch ${res.status}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      await initPhoton({ module: bytes } as never);
    })().catch((e) => {
      photonReady = null; // allow a later retry
      throw e;
    });
  }
  return photonReady;
}

const MAX_BYTES = 8 * 1024 * 1024;
const TARGET_LONGEST = 1200;
const OBSIDIAN: [number, number, number, number] = [10, 15, 13, 255];
const GOLD: [number, number, number, number] = [212, 175, 55, 255];
const PADDING_OBSIDIAN = 90;
const GOLD_FRAME = 3;
/** 1:1 thumbnail edge, in px — grid/card renders never need more. */
const THUMB_TARGET = 512;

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

export function sniffImageType(b: Uint8Array): { mime: string; ext: string } {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { mime: "image/png", ext: "png" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45)
    return { mime: "image/webp", ext: "webp" };
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return { mime: "image/gif", ext: "gif" };
  return { mime: "image/jpeg", ext: "jpg" };
}

async function uploadJpeg(
  bytes: Uint8Array,
  suffix: string,
): Promise<{ publicUrl: string; path: string }> {
  // Spec 017: the plain copy is uploaded as-is, so label it with its REAL type
  // (sniffed from the magic bytes) instead of always calling it a JPEG.
  const kind = sniffImageType(bytes);
  const path = `products/${suffix}-${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await supabaseAdmin.storage
    .from("store-assets")
    .upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (error) throw new Error(error.message);
  const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
  return { publicUrl: pub.publicUrl, path };
}

async function uploadWebp(
  bytes: Uint8Array,
  suffix: string,
): Promise<{ publicUrl: string; path: string }> {
  const path = `products/${suffix}-${crypto.randomUUID()}.webp`;
  const { error } = await supabaseAdmin.storage
    .from("store-assets")
    .upload(path, bytes, { contentType: "image/webp", upsert: false });
  if (error) throw new Error(error.message);
  const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
  return { publicUrl: pub.publicUrl, path };
}

/**
 * Centre-cropped 1:1 WebP thumbnail of the source image.
 *
 * Deliberately derived from the UNBRANDED source: the branded hero carries 90px
 * of obsidian padding plus a gold frame, so squaring that would produce a thumb
 * that is mostly border. Returns null on any failure — a missing thumbnail must
 * never fail the import, which still has its hero image.
 */
async function buildSquareThumb(srcBytes: Uint8Array): Promise<{ publicUrl: string; path: string } | null> {
  let img: PhotonImage | null = null;
  let square: PhotonImage | null = null;
  let scaled: PhotonImage | null = null;
  try {
    img = PhotonImage.new_from_byteslice(srcBytes);
    const box = squareCropBox(img.get_width(), img.get_height());
    square = crop(img, box.x1, box.y1, box.x2, box.y2);
    const side = thumbSide(square.get_width(), THUMB_TARGET);
    scaled = resize(square, side, side, SamplingFilter.Lanczos3);
    return await uploadWebp(scaled.get_bytes_webp(), "thumb");
  } catch (e) {
    void reportServerError({
      source: "store-brand-image-thumb",
      message: e instanceof Error ? e.message : "Unknown thumbnail failure",
      stack: e instanceof Error ? e.stack : null,
      context: {},
    });
    return null;
  } finally {
    safeFree(img);
    safeFree(square);
    safeFree(scaled);
  }
}

export async function brandImageAssetForStore(url: string) {
  let srcBytes: Uint8Array;
  try {
    srcBytes = await fetchImageBytes(url);
  } catch (e: unknown) {
    if (e instanceof SsrfBlockedError) {
      throw new Error("That image URL could not be safely fetched from this hosting region.");
    }
    throw new Error(`source fetch failed: ${e instanceof Error ? e.message : "unknown"}`);
  }

  const plain = await uploadJpeg(srcBytes, "imported");
  // Spec 017 FR-017-11: branding/thumbnail are enhancements. If photon is
  // unavailable, keep the plain upload instead of failing the whole persist.
  try {
    await ensurePhoton();
  } catch (e) {
    await reportServerError({
      source: "brand-image",
      message: `photon_unavailable: ${e instanceof Error ? e.message : String(e)}`,
      route: "brandImageAssetForStore",
      context: {},
    }).catch(() => {});
    return { plainUrl: plain.publicUrl, plainPath: plain.path, brandedUrl: null, brandedPath: null, thumbUrl: null, thumbPath: null };
  }
  const thumb = await buildSquareThumb(srcBytes).catch(() => null);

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

    wm = await getWatermarkImage();
    if (wm) {
      const wmW = wm.get_width();
      const wmH = wm.get_height();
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
    thumbUrl: thumb?.publicUrl ?? null,
    thumbPath: thumb?.path ?? null,
  };
}
