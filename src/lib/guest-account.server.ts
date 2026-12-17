/**
 * Guest → account pipeline.
 *
 * Called from the HitPay webhook and the paid-order delivery worker.
 * Runs entirely server-side with the service role. Failure NEVER breaks the
 * paid order — the webhook catches and logs.
 *
 * Security invariants:
 *   - Never expose "email exists" to the unauthenticated buyer (no
 *     enumeration). The webhook response is `ok` either way.
 *   - Never auto-log-in the guest. Full account access requires clicking
 *     the emailed magic link.
 *   - Never merge order data insecurely into an existing account — we only
 *     write the new order's user_id, nothing else.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTransactionalEmailServer, type SendResult } from "@/lib/email/send.server";
import { formatPriceCents } from "@/lib/store-pricing";
import { orderNeedsShipping } from "@/lib/store/order-fulfilment";
import { rewardDetailsForClaimEmail } from "@/lib/store/free-reward-receipt-presentation";
import {
  fetchRewardShowcase,
  rewardShowcaseIsEmpty,
} from "@/lib/store/reward-showcase.server";

export function isTotalProven(totalCents: unknown): totalCents is number {
  return (
    typeof totalCents === "number" &&
    !Number.isNaN(totalCents) &&
    Number.isFinite(totalCents) &&
    totalCents >= 0
  );
}

const CANONICAL_APP_ORIGIN = "https://ilwirsports.app";
function appOrigin(): string {
  const configured = process.env.PUBLIC_APP_ORIGIN;
  if (configured) {
    try {
      const h = new URL(configured).hostname;
      if (!h.startsWith("id-preview--") && h !== "localhost" && h !== "127.0.0.1") {
        return configured.replace(/\/$/, "");
      }
    } catch {}
  }
  return CANONICAL_APP_ORIGIN;
}

function formatMoney(cents: number, currency: string) {
  return formatPriceCents(cents, currency);
}

async function fetchOrderItemsSummary(orderId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("order_items")
    .select("quantity, product_title, variant_label, customer_input_snapshot")
    .eq("order_id", orderId);
  const { formatFrozenItemSummary } = await import("@/lib/packing-slip");
  return formatFrozenItemSummary((data ?? []) as any[]);
}

/**
 * T023 — does the order contain a digital_download line? Fail-closed false on
 * any read error (the receipt simply omits the library section).
 */
async function orderHasDigitalItems(orderId: string): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin
      .from("order_items")
      // Phase C (C6): order_items has no product_id column — the product is
      // reached through the variant. The old select errored and the receipt
      // never showed "Open my library".
      .select("variant_id, variant:variant_id(products(product_kind))")
      .eq("order_id", orderId);
    if (error) return false;
    return ((data ?? []) as any[]).some(
      (line) => (line as any)?.variant?.products?.product_kind === "digital_download",
    );
  } catch {
    return false;
  }
}

/**
 * Phase E — does this order actually ship?
 *
 * The persisted quote lines are the authority: `delivery_method` on each line
 * (`orders.commerce_quote.lines[]`). Their `product_kind` is only the inventory
 * projection and must never be read as a catalogue kind.
 *
 * Fallbacks, in order:
 *   1. no usable quote (legacy order) → the CATALOGUE kind of each item's
 *      product, reached through the variant (order_items has no product_id —
 *      see `orderHasDigitalItems`). It ships if any product is `physical`.
 *   2. nothing readable → `true`, i.e. the pre-Phase-E copy. A read failure
 *      must never downgrade a jersey receipt to "nothing to ship".
 */
export async function orderNeedsShippingById(orderId: string): Promise<boolean> {
  try {
    const { data, error } = await supabaseAdmin
      .from("orders")
      .select("commerce_quote")
      .eq("id", orderId)
      .maybeSingle();
    const lines = (data as { commerce_quote?: { lines?: unknown } } | null)?.commerce_quote?.lines;
    if (!error && Array.isArray(lines) && lines.length > 0) {
      return orderNeedsShipping(lines as Parameters<typeof orderNeedsShipping>[0]);
    }
  } catch {
    // fall through to the catalogue-kind fallback
  }
  try {
    const { data, error } = await supabaseAdmin
      .from("order_items")
      .select("variant_id, variant:variant_id(products(product_kind))")
      .eq("order_id", orderId);
    if (error) return true;
    const kinds = ((data ?? []) as any[])
      .map((line) => (line as any)?.variant?.products?.product_kind)
      .filter((kind): kind is string => typeof kind === "string");
    if (kinds.length === 0) return true;
    return kinds.includes("physical");
  } catch {
    return true;
  }
}

/**
 * Itemised money breakdown for the receipt email. Reads the persisted order
 * columns (never recomputed) so the receipt can never disagree with the row
 * the customer is charged for. Absent columns stay undefined and the template
 * simply omits that line.
 */
async function fetchOrderBreakdown(orderId: string, currency: string) {
  return fetchOrderBreakdownWith(supabaseAdmin, orderId, currency);
}

/** Test seam: same read logic against an injected client. */
export async function fetchOrderBreakdownForTest(
  db: { from: (table: string) => any },
  orderId: string,
  currency: string,
) {
  return fetchOrderBreakdownWith(db, orderId, currency);
}

async function fetchOrderBreakdownWith(
  db: { from: (table: string) => any },
  orderId: string,
  currency: string,
) {
  // D-275: `orders` has no `discount_cents` column (selecting it made
  // PostgREST return 42703 and every receipt silently lost its breakdown).
  // The discount is derived from the persisted money columns so the receipt
  // always reconciles: subtotal - discount + shipping = total (shipping_cents
  // is the payable, post-shipping-discount amount; tax is always 0).
  const { data, error } = await db
    .from("orders")
    .select("subtotal_cents, shipping_cents, total_cents")
    .eq("id", orderId)
    .maybeSingle();
  if (error) {
    console.error("[guest-account] receipt breakdown read failed", {
      orderId,
      code: (error as { code?: string }).code ?? null,
      message: (error as { message?: string }).message ?? String(error),
    });
    return {};
  }
  const row = (data ?? null) as {
    subtotal_cents: number | null;
    shipping_cents: number | null;
    total_cents: number | null;
  } | null;
  if (!row) return {};
  const out: Record<string, string> = {};
  if (typeof row.subtotal_cents === "number") {
    out.subtotalFormatted = formatPriceCents(row.subtotal_cents, currency);
  }
  const shipping = typeof row.shipping_cents === "number" ? row.shipping_cents : 0;
  if (shipping !== 0) {
    out.shippingFormatted = formatPriceCents(shipping, currency);
  }
  if (typeof row.subtotal_cents === "number" && typeof row.total_cents === "number") {
    const discount = row.subtotal_cents + shipping - row.total_cents;
    // Rendered as a credit; a non-positive gap means no discount was applied.
    if (discount > 0) {
      out.discountFormatted = `-${formatPriceCents(discount, currency)}`;
    }
  }
  return out;
}

/**
 * Look up an auth user by email (case-insensitive). Returns null if none.
 * Only an account whose email is CONFIRMED counts: an unconfirmed sign-up
 * proves nothing about who owns the mailbox, so a guest order is never
 * attached to it.
 */
async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  const target = email.trim().toLowerCase();
  // Paginate up to 20 pages (20k users) — cheap for typical stores.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) throw new Error(error.message);
    const hit = data.users.find((u) => (u.email ?? "").trim().toLowerCase() === target);
    if (hit) return hit.email_confirmed_at ? hit.id : null;
    if (data.users.length < 1000) return null;
  }
  return null;
}

function sanitizeMagicLinkRedirect(raw: string): string {
  const origin = appOrigin();
  try {
    const parsed = new URL(raw, origin);
    const allowedOrigin = new URL(origin).origin;
    if (parsed.origin !== allowedOrigin || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
      return `${allowedOrigin}/orders`;
    }
    return parsed.toString();
  } catch {
    return `${origin}/orders`;
  }
}

async function generateMagicLink(email: string, redirectTo: string): Promise<string | null> {
  try {
    const safeRedirectTo = sanitizeMagicLinkRedirect(redirectTo);
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo: safeRedirectTo },
    });
    if (error) throw error;
    return (data.properties?.action_link as string | undefined) ?? null;
  } catch (e) {
    console.warn("[guest-account] magic link failed", (e as Error).message);
    return null;
  }
}

export interface GuestPaidArgs {
  orderId: string;
  guestEmail: string;
  guestToken: string;
  guestExpiresAt?: string | null;
  shippingName: string | null;
  totalCents: number;
  currency: string;
}

export async function handleGuestOrderPaid(args: GuestPaidArgs): Promise<{
  receipt: SendResult;
  welcome: SendResult;
}> {
  if (!isTotalProven(args.totalCents)) {
    try {
      await supabaseAdmin.from("store_audit_log").insert({
        action: "receipt_email_refused_unproven_total",
        actor: args.guestEmail || "guest",
        entity: "order",
        entity_id: args.orderId,
        after: {
          order_id: args.orderId,
          email: args.guestEmail,
          total_cents: args.totalCents,
          currency: args.currency,
          reason: "totalCents is required and must be a proven non-negative number",
        },
      });
    } catch (e) {
      console.warn("[guest-account] audit log insert failed", (e as Error).message);
    }
    const refused: SendResult = { sent: false, reason: "unproven_total" };
    return { receipt: refused, welcome: refused };
  }

  const email = args.guestEmail.trim().toLowerCase();
  const origin = appOrigin();

  let userId: string | null = null;
  let hasExistingAccount = false;
  try {
    userId = await findAuthUserIdByEmail(email);
    hasExistingAccount = !!userId;
  } catch (e) {
    console.warn("[guest-account] listUsers failed", (e as Error).message);
  }

  // Create stealth account if none exists.
  if (!userId) {
    try {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { source: "guest_checkout", first_order_id: args.orderId },
      });
      if (error) throw error;
      userId = data.user?.id ?? null;
    } catch (e) {
      // Race: another concurrent order may have created it; try lookup once.
      console.warn("[guest-account] createUser failed, retrying lookup", (e as Error).message);
      try {
        userId = await findAuthUserIdByEmail(email);
        hasExistingAccount = !!userId;
      } catch {}
    }
  }

  // Link the order to the resolved user_id (never overwrites, never merges
  // any other account data). Guest columns stay so the signed receipt link
  // keeps working until expiry.
  let orderLinked = false;
  if (userId) {
    try {
      const { data, error } = await supabaseAdmin
        .from("orders")
        .update({ user_id: userId })
        .eq("id", args.orderId)
        .is("user_id", null)
        .select("user_id")
        .maybeSingle();
      if (error) console.warn("[guest-account] order link write failed", error.message);
      orderLinked = !error && data?.user_id === userId;
      if (!orderLinked) {
        const { data: current, error: readError } = await supabaseAdmin
          .from("orders")
          .select("user_id")
          .eq("id", args.orderId)
          .maybeSingle();
        orderLinked = !readError && current?.user_id === userId;
      }
    } catch (e) {
      console.warn("[guest-account] order link failed", (e as Error).message);
    }
    // Phase C (C4): the digital entitlement was granted (user_id NULL) when the
    // guest order turned paid. Linking only the order left it invisible in
    // "My library", which filters product_entitlements.user_id. Link the
    // still-unowned entitlements of THIS order to the same user — never
    // overwrites an owned row. Best-effort: the guest-token link still works.
    if (orderLinked) {
      try {
        const { error: entErr } = await (supabaseAdmin as any)
          .from("product_entitlements")
          .update({ user_id: userId })
          .eq("order_id", args.orderId)
          .is("user_id", null);
        if (entErr) console.warn("[guest-account] entitlement link failed", entErr.message);
      } catch (e) {
        console.warn("[guest-account] entitlement link failed", (e as Error).message);
      }
    }
  }

  // Payment retries and separate orders must not rotate a user's one-time auth
  // token. Keep paid mail on the stable per-order guest receipt credential.
  const expiresAt = args.guestExpiresAt ? Date.parse(args.guestExpiresAt) : null;
  // No account resolved (e.g. the email belongs to an unconfirmed sign-up): the
  // order stays a guest order and its own receipt link is still the way in.
  const guestReceiptLink =
    (orderLinked || !userId) &&
    args.guestToken &&
    (expiresAt === null || (Number.isFinite(expiresAt) && expiresAt > Date.now()))
      ? `${origin}/checkout/success?order_id=${encodeURIComponent(args.orderId)}&token=${encodeURIComponent(args.guestToken)}`
      : null;
  const orderAccessLink = guestReceiptLink ?? `${origin}/login?redirect=%2Forders`;
  const itemsSummary = await fetchOrderItemsSummary(args.orderId);
  const totalFormatted = formatPriceCents(args.totalCents, args.currency);
  const breakdown = await fetchOrderBreakdown(args.orderId, args.currency);

  // (a) Order receipt email
  let receipt: SendResult = { sent: false, reason: "not_attempted" };
  try {
    receipt = await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: email,
      idempotencyKey: `order-receipt:${args.orderId}`,
      templateData: {
        orderId: args.orderId,
        totalFormatted,
        currency: args.currency,
        itemsSummary,
        shippingName: args.shippingName ?? "there",
        magicLink: guestReceiptLink ?? undefined,
        isGuest: true,
        hasDigitalItems: await orderHasDigitalItems(args.orderId),
        needsShipping: await orderNeedsShippingById(args.orderId),
        ...breakdown,
      },
    });
  } catch (e) {
    console.warn("[guest-account] order-receipt send failed", (e as Error).message);
    receipt = { sent: false, reason: "receipt_send_failed" };
  }

  // (b) Welcome / sign-in email
  let welcome: SendResult = { sent: false, reason: "guest_access_unavailable" };
  if (orderLinked) {
    try {
      welcome = await sendTransactionalEmailServer({
        templateName: "guest-welcome",
        recipientEmail: email,
        idempotencyKey: `guest-welcome:${args.orderId}`,
        templateData: {
          shippingName: args.shippingName ?? "there",
          magicLink: orderAccessLink,
          secureOrderLink: !!guestReceiptLink,
          needsEmailSignIn: !guestReceiptLink,
          hasExistingAccount,
        },
      });
    } catch (e) {
      console.warn("[guest-account] guest-welcome send failed", (e as Error).message);
      welcome = { sent: false, reason: "welcome_send_failed" };
    }
  }
  return { receipt, welcome };
}

export interface MemberReceiptArgs {
  userId: string;
  orderId: string;
  shippingName: string | null;
  totalCents: number;
  currency: string;
}

export async function sendMemberOrderReceipt(args: MemberReceiptArgs): Promise<SendResult> {
  if (!isTotalProven(args.totalCents)) {
    try {
      await supabaseAdmin.from("store_audit_log").insert({
        action: "receipt_email_refused_unproven_total",
        actor: args.userId || "member",
        entity: "order",
        entity_id: args.orderId,
        after: {
          order_id: args.orderId,
          user_id: args.userId,
          total_cents: args.totalCents,
          currency: args.currency,
          reason: "totalCents is required and must be a proven non-negative number",
        },
      });
    } catch (e) {
      console.warn("[guest-account] audit log insert failed", (e as Error).message);
    }
    return { sent: false, reason: "unproven_total" };
  }

  // Look up email from auth.
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(args.userId);
  if (error || !data.user?.email) return { sent: false, reason: "member_email_unavailable" };
  const itemsSummary = await fetchOrderItemsSummary(args.orderId);
  const totalFormatted = formatPriceCents(args.totalCents, args.currency);
  return sendTransactionalEmailServer({
    templateName: "order-receipt",
    recipientEmail: data.user.email,
    idempotencyKey: `order-receipt:${args.orderId}`,
    templateData: {
      orderId: args.orderId,
      totalFormatted,
      currency: args.currency,
      itemsSummary,
      shippingName: args.shippingName ?? "there",
      isGuest: false,
      hasDigitalItems: await orderHasDigitalItems(args.orderId),
      needsShipping: await orderNeedsShippingById(args.orderId),
      ...(await fetchOrderBreakdown(args.orderId, args.currency)),
    },
  });
}

export interface FreeClaimReceiptArgs {
  orderId: string;
  /**
   * The authenticated claimer. When set, the address is resolved from auth —
   * the claim form's `email` field is NEVER used for a signed-in caller, or a
   * signed-in claim would become a way to mail an ILWIR receipt (carrying the
   * order reference) to any address an attacker types.
   */
  userId?: string | null;
  /** A signed-out claimer's address, as supplied to (and accepted by) the RPC. */
  guestEmail?: string | null;
  /** The per-order guest receipt credential, so the email can reach the file. */
  guestToken?: string | null;
  /** Authenticated server receipt only; validated against the committed claim. */
  rewardReceipt?: unknown;
}

/**
 * Phase E Task 3 — the receipt for a MYR 0 claim.
 *
 * The free-claim rail (`src/lib/store/free-claim.functions.ts`) sent no mail at
 * all: the owner claimed a free PDF on the live site, the entitlement landed in
 * their library, and `email_send_log` held no row for order `a099bd6d`. The
 * only confirmation was a client-side navigation, so closing the tab left the
 * claim with no trace in the claimer's inbox.
 *
 * This lives beside `handleGuestOrderPaid` and `sendMemberOrderReceipt` on
 * purpose: it reuses THEIR assembly (`fetchOrderItemsSummary`,
 * `orderHasDigitalItems`, `orderNeedsShippingById`, `fetchOrderBreakdown`) so a
 * free claim's receipt cannot drift from a paid one, and it reuses their
 * idempotency key — `order-receipt:<orderId>` — so a claimed order that later
 * also runs the guest paid path can never send two receipts for one order.
 *
 * `needsShipping` / `hasDigitalItems` are DERIVED, not assumed: a free claim
 * writes no `commerce_quote`, so `orderNeedsShippingById` falls through to the
 * catalogue kind of each item's product. A free PHYSICAL freebie therefore
 * still gets shipping copy.
 *
 * Money is read from the order row, never passed in — the receipt must agree
 * with the row the customer can see.
 */
export async function sendFreeClaimReceipt(args: FreeClaimReceiptArgs): Promise<SendResult> {
  const isGuest = !args.userId;

  const { data: orderRow } = await supabaseAdmin
    .from("orders")
    .select("total_cents, currency, shipping_name, guest_token, guest_expires_at, user_id, guest_email, payment_mode, status")
    .eq("id", args.orderId)
    .maybeSingle();
  const row = (orderRow ?? null) as {
    total_cents: number | null;
    currency: string | null;
    shipping_name: string | null;
    guest_token: string | null;
    guest_expires_at: string | null;
    user_id: string | null;
    guest_email: string | null;
    payment_mode: string | null;
    status: string | null;
  } | null;
  if (!row) return { sent: false, reason: "order_unreadable" };

  /*
   * Fix round 1 (M2): `claim_free_product` replays an EXISTING order for a
   * reused idempotency key without checking who is asking. So the receipt goes
   * to the ORDER's own address, and only when the caller is that order's owner:
   * the same signed-in user, or a guest whose typed address is the one the
   * order was claimed with. Anything else sends nothing — the claim result is
   * untouched, only the email is withheld.
   */
  const normalise = (value: string | null | undefined) => (value ?? "").trim().toLowerCase();
  let recipientEmail: string | null = null;
  if (args.userId) {
    if (row.user_id !== args.userId) return { sent: false, reason: "claimer_not_order_owner" };
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(args.userId);
    recipientEmail = error ? null : (data.user?.email ?? null);
    if (!recipientEmail) return { sent: false, reason: "member_email_unavailable" };
  } else {
    const orderEmail = normalise(row.guest_email);
    if (row.user_id !== null || !orderEmail) {
      return { sent: false, reason: "claimer_not_order_owner" };
    }
    if (orderEmail !== normalise(args.guestEmail)) {
      return { sent: false, reason: "claimer_not_order_owner" };
    }
    recipientEmail = orderEmail;
  }

  const currency = row?.currency ?? "MYR";
  const totalCents = typeof row?.total_cents === "number" ? row.total_cents : 0;
  const freeClaim = row.total_cents === 0 && row.payment_mode === "free" && ["paid","packed","shipped","delivered"].includes(row.status ?? "");
  const freeClaimReward = freeClaim && !isGuest ? rewardDetailsForClaimEmail(args.rewardReceipt,args.orderId) : undefined;
  // Owner decision 2026-12-05: the code is presented WITH the paid catalog —
  // recently updated paid products with photos, power-ups as text only.
  // Strictly decorative; a catalog outage must never block the receipt.
  const rewardShowcase = freeClaimReward ? await fetchRewardShowcase(3) : undefined;
  const freeClaimRewardShowcase =
    rewardShowcase && !rewardShowcaseIsEmpty(rewardShowcase) ? rewardShowcase : undefined;

  // Same credential rule as the paid guest receipt: only a live token earns a
  // direct receipt link. Expired or absent → the template falls back to its
  // "sign in with the email you used" copy rather than linking nowhere.
  const token = isGuest ? (args.guestToken ?? row?.guest_token ?? null) : null;
  const expiresAt = row?.guest_expires_at ? Date.parse(row.guest_expires_at) : null;
  const tokenLive =
    !!token && (expiresAt === null || (Number.isFinite(expiresAt) && expiresAt > Date.now()));
  const magicLink = tokenLive
    ? `${appOrigin()}/checkout/success?order_id=${encodeURIComponent(args.orderId)}&token=${encodeURIComponent(token!)}`
    : undefined;

  return sendTransactionalEmailServer({
    templateName: "order-receipt",
    recipientEmail,
    idempotencyKey: `order-receipt:${args.orderId}`,
    templateData: {
      orderId: args.orderId,
      totalFormatted: formatPriceCents(totalCents, currency),
      currency,
      itemsSummary: await fetchOrderItemsSummary(args.orderId),
      shippingName: row?.shipping_name ?? "there",
      magicLink,
      isGuest,
      // Fix round 1 (I1): the claim RPC creates no auth user and the guest's
      // entitlement has no user_id, so there is no account and no library to
      // point at. A member's claim IS linked to their account.
      ...(isGuest ? { accountCreated: false } : {}),
      ...(freeClaim ? { freeClaim: true } : {}),
      ...(freeClaimReward ? { freeClaimReward } : {}),
      ...(freeClaimRewardShowcase ? { freeClaimRewardShowcase } : {}),
      hasDigitalItems: await orderHasDigitalItems(args.orderId),
      needsShipping: await orderNeedsShippingById(args.orderId),
      ...(await fetchOrderBreakdown(args.orderId, currency)),
    },
  });
}

export { formatMoney, appOrigin as getCanonicalAppOrigin };

/** Resend a passwordless sign-in link for an existing/stealth account. */
export async function handleGuestResendLink(args: { orderId: string; email: string; shippingName: string | null }) {
  const email = args.email.trim().toLowerCase();
  const unavailable = "Unable to send a sign-in link right now. Please try again later.";
  let accountId: string | null = null;
  try {
    accountId = await findAuthUserIdByEmail(email);
  } catch {
    throw new Error(unavailable);
  }
  if (!accountId) throw new Error(unavailable);
  const { data: order, error } = await supabaseAdmin.from("orders")
    .select("user_id,guest_email").eq("id", args.orderId).maybeSingle();
  if (error || order?.user_id !== accountId ||
      order.guest_email?.trim().toLowerCase() !== email) throw new Error(unavailable);
  const origin = appOrigin();
  const magicLink = await generateMagicLink(email, `${origin}/orders`);
  if (!magicLink) throw new Error(unavailable);
  const result = await sendTransactionalEmailServer({
    templateName: "guest-welcome",
    recipientEmail: email,
    idempotencyKey: `guest-resend:${email}:${Math.floor(Date.now() / 60000)}`,
    templateData: {
      shippingName: args.shippingName ?? "there",
      magicLink,
      hasExistingAccount: true,
    },
  });
  if (!result.sent) throw new Error(unavailable);
  return result;
}
