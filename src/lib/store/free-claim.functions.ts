/**
 * Spec 015 T031 (FR-D03/FR-D04) — the free-claim rail's only app entry point.
 *
 * A MYR 0 order must NEVER touch HitPay. This server function is the single
 * caller of the T030 RPC `claim_free_product`; it does not import or reach
 * `commerce-payment.server.ts`, so `startQuotedStorePayment` can never run for
 * a free claim (the T031 negative control).
 *
 * Identity: an authenticated caller claims as themselves (`auth.uid()` inside
 * the RPC — we forward their bearer token so the RPC sees the JWT); a signed-out
 * visitor must supply an email and is handled by the same RPC's guest branch
 * (which stores only an `email_hash`, never the raw address).
 *
 * The RPC is the price/stock/limit authority. This layer only:
 *   - resolves the caller (auth or guest email),
 *   - enforces FR-D03 (a free PHYSICAL line requires a shipping address; a free
 *     digital line does not),
 *   - mints the per-attempt idempotency key,
 *   - maps every RPC code to safe, user-facing copy — raw DB text never escapes.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { continueAfterResponse } from "@/lib/worker-request-context.server";

/** Fixed, user-facing copy keyed by the RPC's documented codes. */
export const FREE_CLAIM_COPY = {
  FREE_CLAIM_NOT_FREE: "This item isn't available as a free claim.",
  FREE_CLAIM_LIMIT: "You've already claimed this free item. Each person can claim it once.",
  FREE_CLAIM_EMAIL_REQUIRED: "Enter your email to claim this free item.",
  FREE_CLAIM_ADDRESS_REQUIRED: "Enter your shipping address to claim this free item.",
  FREE_CLAIM_IDEMPOTENCY_REQUIRED: "We couldn't start your claim. Please try again.",
  FREE_CLAIM_IDEMPOTENCY_CONFLICT: "We couldn't recover this claim. Please start a new claim.",
  FREE_CLAIM_MEMBERSHIP_REQUIRED:
    "This item is exclusive to eligible members. Join or upgrade to claim it.",
  FREE_CLAIM_CUSTOMIZATION_UNSUPPORTED:
    "This free personalized item cannot be claimed yet. No order was placed; contact support for help.",
  FREE_CLAIM_RESTRICTION_UNAVAILABLE: "We couldn't verify access to this item. Please try again.",
  OUT_OF_STOCK: "This free item is fully claimed. Check back later.",
  PRODUCT_UNAVAILABLE: "This item isn't available right now.",
} as const;

/** Copy for anything unmapped. Never contains provider or database text. */
export const FREE_CLAIM_GENERIC_ERROR =
  "We couldn't complete your free claim. Please try again.";

/**
 * Map an RPC/transport error to safe copy. Pure and exported so the mapping is
 * testable per code; the returned string is always one of the fixed strings
 * above, so no raw database text can ever reach the shopper.
 */
/** i18n key (store.pdp.freeClaim.err.*) for a claim failure, matched by the same
 * code contract as freeClaimErrorMessage. Render with t() so every locale gets
 * native copy; English remains the base string. */
export function freeClaimErrorKey(raw: unknown): string {
  const text = String(
    (raw as { message?: unknown } | null | undefined)?.message ?? raw ?? "",
  );
  for (const code of Object.keys(FREE_CLAIM_COPY) as Array<keyof typeof FREE_CLAIM_COPY>) {
    if (text.includes(code) || text === FREE_CLAIM_COPY[code])
      return `store.pdp.freeClaim.err.${code}`;
  }
  return "store.pdp.freeClaim.err.GENERIC";
}

export function freeClaimErrorMessage(raw: unknown): string {
  const text = String(
    (raw as { message?: unknown } | null | undefined)?.message ?? raw ?? "",
  );
  for (const code of Object.keys(FREE_CLAIM_COPY) as Array<keyof typeof FREE_CLAIM_COPY>) {
    if (text.includes(code) || text === FREE_CLAIM_COPY[code]) return FREE_CLAIM_COPY[code];
  }
  return FREE_CLAIM_GENERIC_ERROR;
}

const ShippingSchema = z
  .object({
    name: z.string().trim().max(120).optional(),
    phone: z.string().trim().max(30).optional(),
    address: z.string().trim().max(500).optional(),
    city: z.string().trim().max(120).optional(),
    postcode: z.string().trim().max(20).optional(),
    country: z.string().trim().max(80).optional(),
  })
  // D-095: a digital claim carries no address; clients may send `null`.
  .nullish();

export const ClaimFreeSchema = z.object({
  product_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  // Validated manually below so an invalid address yields safe copy, not a raw
  // zod error. Optional: an authenticated claim needs no email at all.
  email: z.string().trim().toLowerCase().max(200).optional().nullable(),
  shipping: ShippingSchema,
  idempotency_key: z.string().trim().min(1).max(200).optional(),
});

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * A free line ships only when it is physical. Digital/external/power-up lines
 * are fulfilled without an address (FR-D03, FR-C).
 */
export function freeLineNeedsShipping(productKind: string | null | undefined): boolean {
  const kind = String(productKind ?? "physical");
  return kind !== "digital_download" && kind !== "external_link" && kind !== "power_up";
}

export function hasShippingAddress(
  shipping: Record<string, string | undefined> | null | undefined,
): boolean {
  if (!shipping) return false;
  return [shipping.name, shipping.address, shipping.city, shipping.postcode].every(
    (value) => typeof value === "string" && value.trim().length > 0,
  );
}

function mintIdempotencyKey(provided?: string): string {
  const trimmed = (provided ?? "").trim();
  if (trimmed) return trimmed;
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  return `fc_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

/** Fix round 1 (M3): the longest the claim response waits on its receipt email. */
const FREE_CLAIM_RECEIPT_TIMEOUT_MS = 3_000;

export const claimFreeProduct = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => ClaimFreeSchema.parse(data))
  .handler(async ({ data }) => {
    const { checkRateLimit } = await import("@/lib/rate-limit.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Resolve the optional caller from the bearer token. A signed-in claim must
    // run as the user so the RPC's `auth.uid()` is populated; a guest claim
    // runs on the service client (auth.uid() NULL) and passes an email.
    let userId: string | null = null;
    let userClient: { rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }> } | null = null;
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
    if (SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY) {
      const { getRequest } = await import("@tanstack/react-start/server");
      const authHeader = getRequest()?.headers?.get("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
      if (token) {
        const { createClient } = await import("@supabase/supabase-js");
        const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
        });
        const { data: claims } = await client.auth.getClaims(token);
        userId = claims?.claims?.sub ?? null;
        if (userId) userClient = client as unknown as typeof userClient;
      }
    }

    const email = (data.email ?? "").trim().toLowerCase();
    if (!userId && !email) {
      throw new Error(FREE_CLAIM_COPY.FREE_CLAIM_EMAIL_REQUIRED);
    }
    if (!userId && !EMAIL_RE.test(email)) {
      throw new Error(FREE_CLAIM_COPY.FREE_CLAIM_EMAIL_REQUIRED);
    }

    const rl = checkRateLimit(
      `free-claim:${userId ?? email}:${data.product_id}`,
      { limit: 10, windowMs: 60_000 },
    );
    if (!rl.ok) throw new Error("Too many claim attempts. Please wait and try again.");

    // FR-D03: a free PHYSICAL line requires a shipping address. Read the kind
    // with the service client (the RPC re-checks availability and price anyway).
    const { data: product, error: productError } = await supabaseAdmin
      .from("products")
      .select("product_kind, billing_model, customer_input_schema")
      .eq("id", data.product_id)
      .maybeSingle();
    if (productError || !product) {
      throw new Error(FREE_CLAIM_COPY.PRODUCT_UNAVAILABLE);
    }
    // The free-claim RPC currently creates an order without a customization
    // snapshot. Reject such claims until the canonical RPC can atomically
    // store and validate the same published input contract as paid orders.
    // Silently stripping a printed name/number would fulfil the wrong item.
    const inputContract = (product as { customer_input_schema?: unknown }).customer_input_schema;
    if (inputContract && typeof inputContract === "object" &&
        (inputContract as { enabled?: unknown }).enabled === true) {
      throw new Error(FREE_CLAIM_COPY.FREE_CLAIM_CUSTOMIZATION_UNSUPPORTED);
    }
    const needsShipping = freeLineNeedsShipping(
      (product as { product_kind?: string | null }).product_kind,
    );
    if (needsShipping && !hasShippingAddress(data.shipping)) {
      throw new Error(FREE_CLAIM_COPY.FREE_CLAIM_ADDRESS_REQUIRED);
    }

    const idempotencyKey = mintIdempotencyKey(data.idempotency_key);
    // `claim_free_product` is added by the T030 migration and is not in the
    // generated Database types yet, so the client is narrowed to the one call
    // this module makes. `PromiseLike`, not `Promise`: a PostgREST builder is a
    // thenable, which is exactly what `await` needs.
    type RpcCaller = {
      rpc: (
        fn: string,
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: unknown }>;
    };
    const client = (userClient ?? supabaseAdmin) as unknown as RpcCaller;
    const { data: result, error } = await client.rpc("claim_free_product", {
      _product_id: data.product_id,
      _variant_id: data.variant_id,
      _email: userId ? null : email,
      _shipping: needsShipping ? data.shipping ?? {} : {},
      _idempotency_key: idempotencyKey,
    });
    if (error) throw new Error(freeClaimErrorMessage(error));

    const orderId = (result as { order_id?: string } | null)?.order_id;
    if (!orderId) throw new Error(FREE_CLAIM_GENERIC_ERROR);
    // Phase C (C5): a guest claim returns its receipt token so the success page
    // can open the guest receipt (and its download links). Signed-in: null.
    const guestToken = userId
      ? null
      : ((result as { guest_token?: string | null } | null)?.guest_token ?? null);

    /**
     * Phase E Task 3 — the claim is only half a purchase without a receipt.
     *
     * This rail sent NO email at all. The owner claimed a free PDF on the live
     * site: order `a099bd6d` went to `paid`, the entitlement reached their
     * library, and `email_send_log` had no row for it. The only confirmation
     * was the client-side navigation to /checkout/success, so closing the tab
     * left the claim with nothing in the claimer's inbox.
     *
     * Strictly best-effort and strictly AFTER the RPC succeeded: a mailer
     * outage must never cost a shopper the thing they just claimed, and a
     * failed claim must never produce a receipt. Same `console.warn` + continue
     * contract as the guest paid path.
     *
     * The recipient is the claim's own identity — the account's address for a
     * signed-in claimer (resolved server-side inside `sendFreeClaimReceipt`,
     * never `data.email`), the typed address for a guest.
     */
    // Fix round 1 (M3): bounded. The claim has already COMMITTED; a hanging
    // mailer must not hold the response until the client times out, because a
    // retry then hits FREE_CLAIM_LIMIT on a claim that actually succeeded.
    const send = (async () => {
      const { sendFreeClaimReceipt } = await import("@/lib/guest-account.server");
      // Use the existing authenticated JWT receipt authority; never mint a
      // coupon from client values, send another claim's code or use service role
      // to impersonate the buyer. Missing optional reward cannot block delivery.
      const rewardReceipt = userId && userClient
        ? await (await import("./free-reward-receipt.server")).readMyFreeRewardReceipt(
            userClient as unknown as import("./free-reward-receipt.server").FreeRewardReceiptRpcClient,
            {claim_order_id:orderId},
          ).catch(()=>undefined)
        : undefined;
      await sendFreeClaimReceipt({
        orderId,
        userId,
        guestEmail: userId ? null : email,
        guestToken,
        rewardReceipt,
      });
    })().catch((e: unknown) => {
      console.warn("[free-claim] order-receipt send failed", (e as Error)?.message);
    });
    /**
     * C-RECEIPT — hand the already-caught promise to THIS request's own
     * `ctx.waitUntil` before racing the response timeout, so the mailer can
     * finish inside the platform's post-response budget instead of being
     * cancelled with the response.
     *
     * This is bounded best-effort continuation, NOT durable delivery and NOT an
     * automatic retry. A context-less runtime (local dev, unit tests) keeps the
     * bounded response and reports the limit instead of implying a guarantee.
     */
    if (continueAfterResponse(send) === "unsupported") {
      console.warn(
        "[free-claim] no request context; receipt continuation is best-effort only",
      );
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), FREE_CLAIM_RECEIPT_TIMEOUT_MS);
    });
    const outcome = await Promise.race([send.then(() => "done" as const), timedOut]);
    clearTimeout(timer);
    if (outcome === "timeout") {
      console.warn(
        `[free-claim] order-receipt send exceeded ${FREE_CLAIM_RECEIPT_TIMEOUT_MS}ms; returning the claim`,
      );
    }

    return { order_id: orderId, guest_token: guestToken };
  });
