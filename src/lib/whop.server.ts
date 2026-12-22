// Whop membership bridge, server-only.
//
// Verify Whop webhook signatures (Standard Webhooks) and create per-buyer
// checkout configurations that carry the Supabase user id to Whop.
//
// Nothing here talks to HitPay and nothing here changes the existing
// membership billing pipeline; see docs/agentic/WHOP_INTEGRATION.md.

import { createHmac, timingSafeEqual } from "crypto";

export type WhopTier = "plus" | "pro" | "elite";

const WHOP_API = "https://api.whop.com/api/v1";

/** Reject a delivery whose timestamp is further than this from now. */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

/** Plan ids come from env so a price change never needs a code change. */
export function whopPlanForTier(tier: WhopTier): string | null {
  const map: Record<WhopTier, string | undefined> = {
    plus: process.env.WHOP_PLAN_PLUS,
    pro: process.env.WHOP_PLAN_PRO,
    elite: process.env.WHOP_PLAN_ELITE,
  };
  return map[tier] ?? null;
}

/**
 * The only source of truth for a tier. A plan id we do not recognise is null,
 * and the caller must refuse the event rather than guess.
 */
export function whopTierForPlan(planId: string | null | undefined): WhopTier | null {
  if (!planId) return null;
  const pairs: Array<[string | undefined, WhopTier]> = [
    [process.env.WHOP_PLAN_PLUS, "plus"],
    [process.env.WHOP_PLAN_PRO, "pro"],
    [process.env.WHOP_PLAN_ELITE, "elite"],
  ];
  for (const [configured, tier] of pairs) {
    if (configured && configured === planId) return tier;
  }
  return null;
}

export type WhopSignatureResult =
  | { ok: true }
  | { ok: false; reason: "missing" | "bad_key" | "stale" | "mismatch" };

/**
 * Standard Webhooks verification.
 * Signed content is `${webhook-id}.${webhook-timestamp}.${rawBody}`.
 * The secret is a `ws_` string; the HMAC key is the base64 remainder.
 * Header form: `v1,<base64 signature>` (space separated when several are sent).
 * A timestamp outside the tolerance window is refused so a captured request
 * cannot be replayed later.
 */
export function verifyWhopSignature(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): WhopSignatureResult {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) {
    return { ok: false, reason: "missing" };
  }

  const timestamp = Number(headers.timestamp);
  if (!Number.isFinite(timestamp)) return { ok: false, reason: "stale" };
  if (Math.abs(nowSeconds - timestamp) > WEBHOOK_TOLERANCE_SECONDS) {
    return { ok: false, reason: "stale" };
  }

  const keyPart = secret.startsWith("ws_") ? secret.slice(3) : secret;
  const key = Buffer.from(keyPart, "base64");
  if (key.length === 0) return { ok: false, reason: "bad_key" };

  const signed = `${headers.id}.${headers.timestamp}.${rawBody}`;
  const expectedBuf = Buffer.from(createHmac("sha256", key).update(signed).digest("base64"));

  for (const candidate of headers.signature.split(" ")) {
    const [version, sig] = candidate.split(",");
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig);
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: true };
    }
  }
  return { ok: false, reason: "mismatch" };
}

/**
 * Create a Whop checkout for one buyer.
 * The Supabase user id rides in `metadata`, which Whop copies onto the
 * membership and the payment, and the webhook reads it back. Metadata is only
 * ever used to *find* the buyer: the tier is always derived from the plan id.
 */
export async function createWhopCheckout(args: {
  userId: string;
  tier: WhopTier;
  returnUrl: string;
}): Promise<{ url: string; checkoutId: string }> {
  const apiKey = process.env.WHOP_API_KEY;
  const planId = whopPlanForTier(args.tier);
  if (!apiKey) throw new Error("WHOP_API_KEY is not set");
  if (!planId) throw new Error(`No Whop plan configured for tier ${args.tier}`);

  const res = await fetch(`${WHOP_API}/checkout_configurations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Api-Version-Date": process.env.WHOP_API_VERSION ?? "2026-12-18",
    },
    body: JSON.stringify({
      variant_id: planId,
      metadata: { supabase_user_id: args.userId, tier: args.tier, source: "ilwir_web" },
      redirect_url: args.returnUrl,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Whop checkout failed: ${res.status} ${body.slice(0, 300)}`);
  }
  const json = (await res.json()) as { id: string; purchase_url: string };
  return { url: json.purchase_url, checkoutId: json.id };
}
