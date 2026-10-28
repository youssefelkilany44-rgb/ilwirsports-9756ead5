/**
 * 026 T054 — the WhatsApp webhook receiver.
 *
 * Two handlers, both fail-closed:
 *
 *   GET  — Meta's subscription handshake. Answers only when
 *          `WHATSAPP_WEBHOOK_VERIFY_TOKEN` is configured and the caller presents
 *          it; otherwise 503 (not configured) or 403 (wrong token).
 *   POST — delivery receipts. Requires a valid `X-Hub-Signature-256` computed
 *          with `WHATSAPP_APP_SECRET`; with no secret configured the endpoint is
 *          closed, because an unverified public writer could forge a "read" on
 *          any row.
 *
 * What is stored is the STATUS ONLY, matched on Meta's message id. The payload
 * is never persisted, never logged, and inbound messages are ignored outright —
 * they carry the sender's phone number, which this app has no reason to keep.
 *
 * Status updates never move backwards: a late `delivered` cannot overwrite a
 * `read`, and neither can overwrite a `failed` we already recorded.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const WHATSAPP_STATUSES = ["sent", "delivered", "read", "failed"] as const;
export type WhatsAppStatus = (typeof WHATSAPP_STATUSES)[number];

/** The statuses a row may still hold when `next` arrives. */
const PRECEDING: Record<WhatsAppStatus, string[]> = {
  sent: ["queued"],
  delivered: ["queued", "sent"],
  read: ["queued", "sent", "delivered"],
  failed: ["queued", "sent"],
};

export type WhatsAppStatusUpdate = { providerMessageId: string; status: WhatsAppStatus };

function env(name: string): string {
  const value = typeof process !== "undefined" ? process.env?.[name] : undefined;
  return typeof value === "string" ? value.trim() : "";
}

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function isWhatsAppStatus(value: string): value is WhatsAppStatus {
  return (WHATSAPP_STATUSES as readonly string[]).includes(value);
}

export function statusesBelow(next: WhatsAppStatus): string[] {
  return PRECEDING[next];
}

/** Every delivery receipt in the payload, deduped by Meta's message id. */
export function extractStatusUpdates(payload: unknown): WhatsAppStatusUpdate[] {
  const seen = new Map<string, WhatsAppStatus>();
  const entries = (payload as { entry?: unknown })?.entry;
  if (!Array.isArray(entries)) return [];

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const statuses = (change as { value?: { statuses?: unknown } })?.value?.statuses;
      if (!Array.isArray(statuses)) continue;
      for (const item of statuses) {
        const id = (item as { id?: unknown })?.id;
        const status = (item as { status?: unknown })?.status;
        if (typeof id !== "string" || !id) continue;
        if (typeof status !== "string" || !isWhatsAppStatus(status)) continue;
        seen.set(id, status);
      }
    }
  }

  return [...seen.entries()].map(([providerMessageId, status]) => ({ providerMessageId, status }));
}

/** Constant-time comparison for the handshake token. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i += 1) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Meta signs the raw body with the app secret: `sha256=<hex>`. */
export async function verifyWhatsAppSignature(
  rawBody: string,
  header: string | null,
  appSecret: string,
): Promise<boolean> {
  const hex = (header ?? "").trim();
  const signature = hexToBytes(hex.startsWith("sha256=") ? hex.slice(7) : hex);
  if (!signature) return false;
  const encoder = new TextEncoder();
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(appSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify("HMAC", key, signature, encoder.encode(rawBody));
  } catch {
    return false;
  }
}

export async function handleWhatsAppVerification(request: Request): Promise<Response> {
  const expected = env("WHATSAPP_WEBHOOK_VERIFY_TOKEN");
  if (!expected) return json({ ok: false, error: "not_configured" }, 503);

  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode !== "subscribe" || !token || !safeEqual(token, expected)) {
    return json({ ok: false, error: "forbidden" }, 403);
  }
  // Meta expects the challenge echoed as plain text.
  return new Response(challenge ?? "", { status: 200, headers: { "content-type": "text/plain" } });
}

export async function handleWhatsAppEvent(request: Request): Promise<Response> {
  const secret = env("WHATSAPP_APP_SECRET");
  if (!secret) return json({ ok: false, error: "not_configured" }, 503);

  const raw = await request.text();
  if (!(await verifyWhatsAppSignature(raw, request.headers.get("x-hub-signature-256"), secret))) {
    return json({ ok: false, error: "invalid_signature" }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "invalid_payload" }, 400);
  }

  const updates = extractStatusUpdates(payload);
  for (const update of updates) {
    const { error } = await supabaseAdmin
      .from("whatsapp_message_log")
      .update({ status: update.status })
      .eq("provider_message_id", update.providerMessageId)
      .in("status", statusesBelow(update.status));
    if (error) {
      // A retry from Meta is the right response to a storage failure.
      return json({ ok: false, error: "store_failed" }, 500);
    }
  }

  return json({ ok: true, processed: updates.length }, 200);
}
