// Whop membership bridge, server-only.
// Two jobs: verify Whop webhook signatures (Standard Webhooks spec) and create
// per-buyer checkout configurations that carry the Supabase user id to Whop.
//
// Nothing here talks to HitPay and nothing here changes the existing
// membership billing pipeline; see docs/agentic/WHOP_INTEGRATION.md.

import { createHmac, timingSafeEqual } from "crypto";

export type WhopTier = "plus" | "pro" | "elite";

const WHOP_API = "https://api.whop.com/api/v1";

/** Plan ids come from env so a price change never needs a code change. */
export function whopPlanForTier(tier: WhopTier): string | null {
  const map: Record<WhopTier, string | undefined> = {
    plus: process.env.WHOP_PLAN_PLUS,
    pro: process.env.WHOP_PLAN_PRO,
    elite: process.env.WHOP_PLAN_ELITE,
  };
  return map[tier] ?? null;
}

export function whopTierForPlan(planId: string | null | undefined): WhopTier | null {
  if (!planId) return null;
  if (planId === process.env.WHOP_PLAN_PLUS) return "plus";
  if (planId === process.env.WHOP_PLAN_PRO) return "pro";
  if (planId === process.env.WHOP_PLAN_ELITE) return "elite";
  return null;
}

/**
 * Standard Webhooks verification.
 * Signed content is `${webhook-id}.${webhook-timestamp}.${rawBody}`.
 * The secret is a `ws_` string; the HMAC key is the base64 remainder.
 * Header form: `v1,<base64 signature>` (space separated when several are sent).
 */
export function verifyWhopSignature(
  rawBody: string,
  headers: { id: string | null; timestamp: string | null; signature: string | null },
  secret: string | null | undefined,
): boolean {
  if (!secret || !headers.id || !headers.timestamp || !headers.signature) return false;
  const keyPart = secret.startsWith("ws_") ? secret.slice(3) : secret;
  let key: Buffer;
  try {
    key = Buffer.from(keyPart, "base64");
  } catch {
    return false;
  }
  if (key.length === 0) return false;

  const signed = `${headers.id}.${headers.timestamp}.${rawBody}`;
  const expected = createHmac("sha256", key).update(signed).digest("base64");
  const expectedBuf = Buffer.from(expected);

  for (const candidate of headers.signature.split(" ")) {
    const [version, sig] = candidate.split(",");
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig);
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) return true;
  }
  return false;
}

/**
 * Create a Whop checkout for one buyer.
 * The Supabase user id rides in `metadata`, which Whop copies onto the
 * membership and the payment, and the webhook reads it back.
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
