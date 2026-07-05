/**
 * Guest → account pipeline.
 *
 * Called from the HitPay webhook when a guest order transitions to `paid`.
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
import { sendTransactionalEmailServer } from "@/lib/email/send.server";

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
  const v = (cents ?? 0) / 100;
  return `${currency.toUpperCase()} ${v.toFixed(2)}`;
}

async function fetchOrderItemsSummary(orderId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("order_items")
    .select("quantity, product_title, variant_label")
    .eq("order_id", orderId);
  const rows = (data ?? []) as any[];
  if (rows.length === 0) return "Your ILWIR order";
  return rows
    .map((r) =>
      `${r.product_title ?? "Item"}${r.variant_label ? ` (${r.variant_label})` : ""} × ${r.quantity ?? 1}`,
    )
    .join(" · ");
}

/** Look up an auth user by email (case-insensitive). Returns null if none. */
async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  const target = email.trim().toLowerCase();
  // Paginate up to 20 pages (20k users) — cheap for typical stores.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({
      page,
      perPage: 1000,
    });
    if (error) throw new Error(error.message);
    const hit = data.users.find(
      (u) => (u.email ?? "").trim().toLowerCase() === target,
    );
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}

async function generateMagicLink(email: string, redirectTo: string): Promise<string | null> {
  try {
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { redirectTo },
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
  shippingName: string | null;
  totalCents: number;
  currency: string;
}

export async function handleGuestOrderPaid(args: GuestPaidArgs) {
  const email = args.guestEmail.trim().toLowerCase();
  const origin = appOrigin();
  const receiptRedirect = `${origin}/orders`;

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
  if (userId) {
    try {
      await supabaseAdmin
        .from("orders")
        .update({ user_id: userId })
        .eq("id", args.orderId)
        .is("user_id", null);
    } catch (e) {
      console.warn("[guest-account] order link failed", (e as Error).message);
    }
  }

  const magicLink = await generateMagicLink(email, receiptRedirect);
  const itemsSummary = await fetchOrderItemsSummary(args.orderId);
  const totalFormatted = ((args.totalCents ?? 0) / 100).toFixed(2);

  // (a) Order receipt email
  try {
    await sendTransactionalEmailServer({
      templateName: "order-receipt",
      recipientEmail: email,
      idempotencyKey: `order-receipt:${args.orderId}`,
      templateData: {
        orderId: args.orderId,
        totalFormatted,
        currency: args.currency,
        itemsSummary,
        shippingName: args.shippingName ?? "there",
        magicLink: magicLink ?? undefined,
        isGuest: true,
      },
    });
  } catch (e) {
    console.warn("[guest-account] order-receipt send failed", (e as Error).message);
  }

  // (b) Welcome / sign-in email
  try {
    await sendTransactionalEmailServer({
      templateName: "guest-welcome",
      recipientEmail: email,
      idempotencyKey: `guest-welcome:${args.orderId}`,
      templateData: {
        shippingName: args.shippingName ?? "there",
        magicLink: magicLink ?? undefined,
        hasExistingAccount,
      },
    });
  } catch (e) {
    console.warn("[guest-account] guest-welcome send failed", (e as Error).message);
  }
}

export interface MemberReceiptArgs {
  userId: string;
  orderId: string;
  shippingName: string | null;
  totalCents: number;
  currency: string;
}

export async function sendMemberOrderReceipt(args: MemberReceiptArgs) {
  // Look up email from auth.
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(args.userId);
  if (error || !data.user?.email) return;
  const itemsSummary = await fetchOrderItemsSummary(args.orderId);
  const totalFormatted = ((args.totalCents ?? 0) / 100).toFixed(2);
  await sendTransactionalEmailServer({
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
    },
  });
}

export { formatMoney };

/** Resend a passwordless sign-in link for an existing/stealth account. */
export async function handleGuestResendLink(args: { email: string; shippingName: string | null }) {
  const origin = appOrigin();
  const magicLink = await generateMagicLink(args.email, `${origin}/orders`);
  await sendTransactionalEmailServer({
    templateName: "guest-welcome",
    recipientEmail: args.email,
    idempotencyKey: `guest-resend:${args.email}:${Math.floor(Date.now() / 60000)}`,
    templateData: {
      shippingName: args.shippingName ?? "there",
      magicLink: magicLink ?? undefined,
      hasExistingAccount: true,
    },
  });
}
