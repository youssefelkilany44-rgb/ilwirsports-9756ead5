/**
 * Spec 017 FR-017-22 — server-side payment-QR verification for the MCP
 * connector (and any server caller). Server-only.
 *
 * Pipeline:
 *   1. Fetch the image through the SSRF guard (8 MB cap).
 *   2. PNG → decode pixels with fast-png and read the QR with jsQR (pure JS,
 *      no wasm). Any other format (JPEG / WebP / HEIC) → read the QR text with
 *      the vision model already used for receipt OCR (Lovable AI gateway).
 *   3. STRICTLY validate the decoded text with parsePaymentQrPayload — EMVCo
 *      TLV + CRC-16 + country, or a known Malaysian payment link. The vision
 *      model only transcribes; it never decides validity. Spec 018
 *      FR-018-06 (D-216/D-136): a vision-only transcription is a GUESS and is
 *      never accepted as a decoded QR — it fails with `qr_unreadable`.
 *   4. Store the image in the private `manual-payments` bucket (same bucket
 *      the app wizard and updateSessionPaymentQr require) and return a
 *      long-lived signed URL.
 */
import { assertSafeUrl } from "@/lib/ssrf-guard.server";
import { parsePaymentQrPayload, type ParsedPaymentQr } from "@/lib/payment-qr-payload";

const MAX_BYTES = 8 * 1024 * 1024;

export type VerifiedPaymentQr = {
  ok: true;
  signedUrl: string;
  storagePath: string;
  decodedBy: "jsqr" | "vision";
  parsed: Extract<ParsedPaymentQr, { ok: true }>;
  label: string;
};
export type PaymentQrFailure = { ok: false; code: string; reason: string };

async function fetchBytes(url: string): Promise<{ bytes: Uint8Array; type: string }> {
  await assertSafeUrl(url);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, redirect: "manual", headers: { Accept: "image/*" } });
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      if (!next) throw new Error("redirect without location");
      const abs = new URL(next, url).toString();
      await assertSafeUrl(abs); // re-check the redirect target
      return fetchBytes(abs);
    }
    if (!res.ok) throw new Error(`image fetch ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) throw new Error("image too large (max 8 MB)");
    return { bytes: buf, type: res.headers.get("content-type") ?? "" };
  } finally {
    clearTimeout(t);
  }
}

function isPng(b: Uint8Array) {
  return b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
}

async function decodePngQr(bytes: Uint8Array): Promise<string | null> {
  const { decode } = await import("fast-png");
  const jsQR = (await import("jsqr")).default;
  const img: any = decode(bytes);
  const { width, height, channels } = img;
  const src: ArrayLike<number> = img.data;
  const depth = img.depth ?? 8;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const scale = depth === 16 ? 1 / 257 : 1;
  for (let i = 0, j = 0; i < width * height; i++) {
    const o = i * channels;
    const r = src[o] * scale;
    const g = (channels >= 3 ? src[o + 1] : src[o]) * scale;
    const b = (channels >= 3 ? src[o + 2] : src[o]) * scale;
    rgba[j++] = r;
    rgba[j++] = g;
    rgba[j++] = b;
    rgba[j++] = 255;
  }
  const hit = jsQR(rgba, width, height, { inversionAttempts: "attemptBoth" });
  return hit?.data ?? null;
}

async function visionReadQr(bytes: Uint8Array, type: string): Promise<string | null> {
  const apiKey = process.env.LOVABLE_API_KEY;
  if (!apiKey) return null;
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const mime = /png|jpe?g|webp|gif|heic|heif/i.test(type) ? type : "image/jpeg";
  const dataUrl = `data:${mime};base64,${btoa(bin)}`;
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "google/gemini-3-flash-preview",
      max_tokens: 600,
      messages: [
        {
          role: "system",
          content:
            "You read QR codes. Return ONLY the exact raw text encoded in the single QR code in the image, character for character, with no explanation. If there is no readable QR code, return NONE.",
        },
        { role: "user", content: [{ type: "image_url", image_url: { url: dataUrl } }] },
      ],
    }),
  });
  if (!res.ok) return null;
  const body: any = await res.json().catch(() => null);
  const text = String(body?.choices?.[0]?.message?.content ?? "").trim().replace(/^`+|`+$/g, "").trim();
  return !text || /^none$/i.test(text) ? null : text;
}

function labelFor(p: Extract<ParsedPaymentQr, { ok: true }>): string {
  if (p.kind === "payment_url") return `Payment link · ${p.host}`;
  const who = p.merchantName ? ` · ${p.merchantName}` : "";
  return `${p.isDuitNow ? "DuitNow QR" : "Malaysia National QR"}${who}`;
}

/**
 * Spec 018 FR-018-06 (D-216/D-136) — a vision-model transcription is NEVER
 * proof of a decoded QR. The model has been observed to invent plausible hosts
 * (maps.google.com, qrs.ly, arweave.net) for images it cannot actually read,
 * including images on the app's own storage. Only a local jsQR decode counts.
 * When the only "read" came from the vision fallback, refuse with a clear,
 * actionable error instead of trusting the guess.
 */
export function rejectVisionOnly(
  decodedBy: "jsqr" | "vision",
  raw: string | null,
): { ok: false; code: "qr_not_found" | "qr_unreadable"; reason: string } | null {
  if (!raw) {
    return {
      ok: false,
      code: "qr_not_found",
      reason: "No readable QR code was found in that image. Send a clear, uncropped screenshot of your DuitNow QR.",
    };
  }
  if (decodedBy === "vision") {
    return {
      ok: false,
      code: "qr_unreadable",
      reason: "We couldn't decode the QR in that image. Upload a sharper, cropped photo of just the QR.",
    };
  }
  return null;
}

export async function verifyAndStorePaymentQr(args: {
  imageUrl: string;
  ownerUserId: string;
  supabaseAdmin: any;
}): Promise<VerifiedPaymentQr | PaymentQrFailure> {
  let img: { bytes: Uint8Array; type: string };
  try {
    img = await fetchBytes(args.imageUrl);
  } catch (e) {
    return { ok: false, code: "image_unreachable", reason: `Could not fetch the QR image: ${e instanceof Error ? e.message : "error"}` };
  }

  let raw: string | null = null;
  let decodedBy: "jsqr" | "vision" = "jsqr";
  if (isPng(img.bytes)) {
    try {
      raw = await decodePngQr(img.bytes);
    } catch {
      raw = null;
    }
  }
  if (!raw) {
    decodedBy = "vision";
    raw = await visionReadQr(img.bytes, img.type);
  }
  // A vision-only "read" is a guess, never a verified decode — refuse it.
  const rejected = rejectVisionOnly(decodedBy, raw);
  if (rejected) return rejected;
  const parsed = parsePaymentQrPayload(raw);
  if (!parsed.ok) return { ok: false, code: parsed.code, reason: parsed.reason };

  const ext = isPng(img.bytes) ? "png" : /webp/i.test(img.type) ? "webp" : "jpg";
  const path = `${args.ownerUserId}/qr-mcp-${Date.now()}.${ext}`;
  const up = await args.supabaseAdmin.storage
    .from("manual-payments")
    .upload(path, img.bytes, { contentType: img.type || `image/${ext}`, upsert: false });
  if (up.error) return { ok: false, code: "storage_failed", reason: `Could not store the QR: ${up.error.message}` };
  const { data: signed } = await args.supabaseAdmin.storage
    .from("manual-payments")
    .createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
  if (!signed?.signedUrl) return { ok: false, code: "storage_failed", reason: "Could not sign the stored QR." };

  return { ok: true, signedUrl: signed.signedUrl, storagePath: path, decodedBy, parsed, label: labelFor(parsed) };
}


/**
 * MCP entry: verify + store under the caller's own folder and audit. The
 * service client is used ONLY for the private manual-payments bucket path
 * `<callerUserId>/…` and the audit row — never for any other user's data.
 */
export async function uploadPaymentQrForCaller(imageUrl: string, callerUserId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await verifyAndStorePaymentQr({ imageUrl, ownerUserId: callerUserId, supabaseAdmin });
  if (r.ok) {
    try {
      await (supabaseAdmin as any).from("store_audit_log").insert({
        actor: callerUserId,
        action: "mcp.host_upload_payment_qr",
        entity: "manual-payments",
        entity_id: null,
        after: { via: "mcp", path: r.storagePath, decoded_by: r.decodedBy, kind: r.parsed.kind },
      });
    } catch {
      /* audit best-effort */
    }
  }
  return r;
}
