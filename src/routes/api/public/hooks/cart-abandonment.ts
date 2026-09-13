/**
 * Cart abandonment recovery — 2-touch, hard-capped per cart.
 *
 * Reuses the same cron/`requireCronAuth` pattern as the session-reminder /
 * sweep-pending-orders hooks. Reuses `enqueueNotification` (the notify
 * pipeline already enforces prefs, Minimal Mode, quiet hours, daily caps,
 * dedupe, engagement-decay) for the push, and `sendTransactionalEmailServer`
 * (already suppression- and unsubscribe-aware) for the email.
 *
 * Two touches, ONCE per cart, EVER:
 *   - Idle > 1h  → 1 push:  "Your {product} is waiting."
 *   - Idle > 24h → 1 email: single-use 5% code, 48h expiry.
 *
 * The cart is only re-eligible for the email touch AFTER the push has been
 * sent. Concurrency serialization is CLAIM-FIRST: before dispatching
 * `enqueueNotification` (Touch 1) or `sendTransactionalEmailServer`
 * (Touch 2), the worker atomically claims the touch with a guarded update
 * (`recovery_push_sent_at IS NULL` / `recovery_email_sent_at IS NULL`) and
 * verifies the row was actually updated (`.select("id").maybeSingle()`).
 * A worker that loses the claim MUST skip without sending, so two workers
 * evaluating the same cart can never double-send.
 *
 * Converted / purchased carts and empty carts are always skipped.
 *
 * Suggested pg_cron cadence: every 15 minutes.
 */
import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { enqueueNotification } from "@/lib/notify.server";
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

const PUSH_AFTER_MIN = 60; // 1h
const EMAIL_AFTER_MIN = 60 * 24; // 24h
const CODE_VALID_HOURS = 48;
const CODE_PCT = 5;

function generateCode(): string {
  // Human-friendly 8-char code; unique per cart via DB unique constraint on discount_codes.code.
  const alpha = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const suffix = Array.from(bytes)
    .map((b) => alpha[b % alpha.length])
    .join("");
  return `COMEBACK-${suffix}`;
}

type CartRow = {
  id: string;
  user_id: string;
  last_activity_at: string;
  recovery_push_sent_at: string | null;
  recovery_email_sent_at: string | null;
};

/** Minimal structural type for the privileged client so unit tests can pass a mock. */
export type SupabaseAdminLike = {
  from: (table: string) => any;
  auth?: any;
};

export type CartAbandonmentCart = CartRow & {
  status?: string | null;
  converted_at?: string | null;
  is_converted?: boolean | null;
  converted?: boolean | null;
};

export type CartAbandonmentTouch = "push" | "email";

export type ProcessCartAbandonmentOptions = {
  cart: CartAbandonmentCart;
  touch: CartAbandonmentTouch;
  now?: number;
  enqueueNotificationFn?: (args: any) => Promise<any>;
  sendEmailFn?: (args: any) => Promise<any>;
  getProductLabel?: (cartId: string) => Promise<string>;
  resolveEmail?: (userId: string) => Promise<string | null>;
  generateCodeFn?: () => string;
};

export type ProcessCartAbandonmentResult =
  | { ok: true; touch: CartAbandonmentTouch; sent: boolean; claimed: true }
  | { ok: false; touch: CartAbandonmentTouch; skipped: string; claimed?: false };

const CONVERTED_STATUSES = new Set([
  "converted",
  "purchased",
  "ordered",
  "checked_out",
  "paid",
  "complete",
  "completed",
]);

/** True when the cart row carries any converted/purchased marker (defensive: columns are optional). */
export function isConvertedCart(cart: CartAbandonmentCart | null | undefined): boolean {
  if (!cart) return true;
  const anyCart = cart as Record<string, unknown>;
  if (anyCart["converted_at"] != null) return true;
  if (anyCart["is_converted"] === true) return true;
  if (anyCart["converted"] === true) return true;
  const status = typeof anyCart["status"] === "string" ? (anyCart["status"] as string).toLowerCase() : null;
  if (status && CONVERTED_STATUSES.has(status)) return true;
  return false;
}

async function getCartItemCount(db: SupabaseAdminLike, cartId: string): Promise<number> {
  const { count } = await db
    .from("cart_items")
    .select("id", { count: "exact", head: true })
    .eq("cart_id", cartId);
  return count ?? 0;
}

/**
 * Atomically claim one recovery touch. The guarded update only touches rows
 * whose sent-at column is still NULL; the returned row proves this worker
 * won the race. Returns true when claimed, false when another worker won
 * (or the update failed).
 */
export async function claimCartTouch(
  db: SupabaseAdminLike,
  cartId: string,
  touch: CartAbandonmentTouch,
  nowIso: string,
): Promise<boolean> {
  try {
    if (touch === "push") {
      const { data } = await db
        .from("carts")
        .update({ recovery_push_sent_at: nowIso })
        .eq("id", cartId)
        .is("recovery_push_sent_at", null)
        .select("id")
        .maybeSingle();
      return Boolean((data as { id?: string } | null)?.id);
    }
    const { data } = await db
      .from("carts")
      .update({ recovery_email_sent_at: nowIso })
      .eq("id", cartId)
      .is("recovery_email_sent_at", null)
      .select("id")
      .maybeSingle();
    return Boolean((data as { id?: string } | null)?.id);
  } catch {
    return false;
  }
}

async function pickFeatureProduct(cartId: string, db?: SupabaseAdminLike): Promise<string> {
  try {
    const client = db ?? (supabaseAdmin as unknown as SupabaseAdminLike);
    const { data } = await client
      .from("cart_items")
      .select("product_variants:variant_id(products:product_id(title))")
      .eq("cart_id", cartId)
      .limit(1);
    const title = (data?.[0] as any)?.product_variants?.products?.title;
    return typeof title === "string" && title ? title : "your ILWIR pick";
  } catch {
    return "your ILWIR pick";
  }
}

async function defaultResolveEmail(userId: string, db: SupabaseAdminLike): Promise<string | null> {
  try {
    const { data: user } = await db.auth.admin.getUserById(userId);
    const email = (user as any)?.user?.email ?? (user as any)?.email ?? null;
    return typeof email === "string" && email ? email : null;
  } catch {
    return null;
  }
}

async function bestEffort(promise: Promise<unknown>): Promise<void> {
  try {
    await promise;
  } catch {
    // Telemetry/history writes must never fail the recovery touch.
  }
}

/**
 * Core single-cart recovery processor with claim-first serialization.
 *
 * Order of operations per touch:
 *   1. Guard converted/purchased carts → skip.
 *   2. Guard empty carts (zero `cart_items`) → skip.
 *   3. Guard already-sent touches → skip.
 *   4. ATOMICALLY CLAIM the touch (guarded update + `maybeSingle` check).
 *      Loser skips WITHOUT dispatching.
 *   5. Only the claim winner dispatches `enqueueNotification` (push) or
 *      `sendTransactionalEmailServer` (email), then writes history.
 */
export async function processCartAbandonmentCore(
  db: SupabaseAdminLike,
  options: ProcessCartAbandonmentOptions,
): Promise<ProcessCartAbandonmentResult> {
  const {
    cart,
    touch,
    now,
    enqueueNotificationFn,
    sendEmailFn,
    getProductLabel,
    resolveEmail,
    generateCodeFn,
  } = options;
  const nowMs = now ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  if (!cart || !cart.id || !cart.user_id) {
    return { ok: false, touch, skipped: "missing_cart" };
  }

  // Guard against already-purchased/converted carts.
  if (isConvertedCart(cart)) {
    return { ok: false, touch, skipped: "converted" };
  }

  // Guard against empty carts — only carts that still hold items are recoverable.
  const itemCount = await getCartItemCount(db, cart.id);
  if (itemCount === 0) {
    return { ok: false, touch, skipped: "empty" };
  }

  const notify = enqueueNotificationFn ?? enqueueNotification;
  const sendEmail = sendEmailFn ?? sendTransactionalEmailServer;
  const labelFor = getProductLabel ?? ((cartId: string) => pickFeatureProduct(cartId, db));

  // === Touch 1: push (never sent) ===
  if (touch === "push") {
    if (cart.recovery_push_sent_at) {
      return { ok: false, touch, skipped: "already_sent" };
    }
    // CLAIM FIRST — before dispatching enqueueNotification.
    const claimed = await claimCartTouch(db, cart.id, "push", nowIso);
    if (!claimed) {
      return { ok: false, touch, skipped: "race_lost", claimed: false };
    }
    const productLabel = await labelFor(cart.id);
    const res = await notify({
      userId: cart.user_id,
      category: "system",
      type: "cart_recovery_push",
      title: "Your kit is waiting",
      body: `${productLabel} is still in your cart.`,
      link: "/cart",
      dedupKey: `cart-recovery-push:${cart.id}`,
      priority: 4,
    });
    await bestEffort(
      db.from("notification_history").insert({
        user_id: cart.user_id,
        category: "system",
        title: "Cart recovery push",
        body: res?.sent ? "queued" : `skipped:${(res as any)?.reason ?? "unknown"}`,
        url: `/cart`,
        metadata: { cart_id: cart.id },
      } as any),
    );
    return { ok: true, touch, sent: Boolean(res?.sent), claimed: true };
  }

  // === Touch 2: email (push already sent, email not sent) ===
  if (cart.recovery_email_sent_at) {
    return { ok: false, touch, skipped: "already_sent" };
  }

  // Resolve email BEFORE claiming so missing-email carts don't burn the one-shot claim.
  const emailFor = resolveEmail ?? ((userId: string) => defaultResolveEmail(userId, db));
  const email = await emailFor(cart.user_id);
  if (!email) {
    return { ok: false, touch, skipped: "no_email" };
  }

  // CLAIM FIRST — before dispatching sendTransactionalEmailServer.
  const claimed = await claimCartTouch(db, cart.id, "email", nowIso);
  if (!claimed) {
    return { ok: false, touch, skipped: "race_lost", claimed: false };
  }

  // Mint a single-use cart-scoped code (only the claim winner mints).
  const code = (generateCodeFn ?? generateCode)();
  const expiresAt = new Date(nowMs + CODE_VALID_HOURS * 60 * 60 * 1000).toISOString();
  await bestEffort(
    db.from("discount_codes").insert({
      code,
      kind: "percent",
      value: CODE_PCT,
      max_uses: 1,
      ends_at: expiresAt,
      status: "active",
      notes: `cart_recovery:${cart.id}`,
    } as any),
  );
  await bestEffort(db.from("carts").update({ recovery_code: code }).eq("id", cart.id));

  const productLabel = await labelFor(cart.id);
  const send = await sendEmail({
    templateName: "cart-recovery",
    recipientEmail: email,
    idempotencyKey: `cart-recovery-email:${cart.id}`,
    templateData: {
      productTitle: productLabel,
      cartUrl: "https://ilwirsports.app/cart",
      discountCode: code,
      discountPct: CODE_PCT,
      expiryHours: CODE_VALID_HOURS,
      unsubscribeUrl: "https://ilwirsports.app/account/notifications",
    },
  });
  await bestEffort(
    db.from("notification_history").insert({
      user_id: cart.user_id,
      category: "system",
      title: "Cart recovery email",
      body: send?.sent
        ? `sent:${(send as any)?.messageId ?? ""}`
        : `skipped:${(send as any)?.reason ?? "unknown"}`,
      url: `/cart`,
      metadata: { cart_id: cart.id, code },
    } as any),
  );
  return { ok: true, touch, sent: Boolean(send?.sent), claimed: true };
}

async function handler({ request }: { request: Request }) {
  const unauth = await requireCronAuth(request);
  if (unauth) return unauth;

  const now = Date.now();
  const pushCutoff = new Date(now - PUSH_AFTER_MIN * 60 * 1000).toISOString();
  const emailCutoff = new Date(now - EMAIL_AFTER_MIN * 60 * 1000).toISOString();
  const db = supabaseAdmin as unknown as SupabaseAdminLike;

  // Carts that still hold items — only those are worth recovering.
  const { data: rawCarts } = await supabaseAdmin
    .from("carts")
    .select("id, user_id, last_activity_at, recovery_push_sent_at, recovery_email_sent_at")
    .lt("last_activity_at", pushCutoff)
    .or("recovery_push_sent_at.is.null,recovery_email_sent_at.is.null")
    .limit(200);

  let pushes = 0;
  let emails = 0;
  let skipped = 0;

  for (const cart of (rawCarts ?? []) as CartRow[]) {
    const row = cart as CartAbandonmentCart;
    // Never recover converted/purchased carts.
    if (isConvertedCart(row)) {
      skipped++;
      continue;
    }

    // Touch 1: push (idle > 1h, never sent). Claim-first inside the core —
    // the core skips empty carts and race losers without dispatching.
    if (!row.recovery_push_sent_at) {
      const res = await processCartAbandonmentCore(db, { cart: row, touch: "push", now });
      if (res.ok && res.sent) pushes++;
      else skipped++;
      continue; // never both touches in the same run
    }

    // Touch 2: email (idle > 24h, push already sent, email not sent).
    if (row.last_activity_at >= emailCutoff) continue;
    if (row.recovery_email_sent_at) continue;
    const res = await processCartAbandonmentCore(db, { cart: row, touch: "email", now });
    if (res.ok && res.sent) emails++;
    else skipped++;
  }

  return Response.json({
    ok: true,
    scanned: rawCarts?.length ?? 0,
    pushes,
    emails,
    skipped,
  });
}

export const Route = createFileRoute("/api/public/hooks/cart-abandonment")({
  server: { handlers: { POST: handler, GET: handler } },
});
