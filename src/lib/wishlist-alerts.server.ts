import { promotionRpc } from "@/lib/email/forward-promotion-db.server";
/** Durable wishlist promotion worker. Uses the existing event/log tables and
 * shared marketing transport; never converts a wishlist save into consent.
 * Candidate migration and explicit operator activation required. */
import { z } from "zod";
import { marketingTransport } from "@/lib/email/marketing-transport.server";
import {
  marketingFooter,
  MARKETING_PURPOSE,
  type MarketingTransport,
} from "@/lib/email/marketing-send";
import {
  marketingMailHeaders,
  signUnsubscribeToken,
  unsubscribeUrlFor,
} from "@/lib/email/marketing-consent";
import { escapeCampaignHtml } from "@/lib/email/campaign-link-policy";
import { productUrl, isValidProductUrl } from "@/lib/product-urls";
const eventId = z.string().regex(/^[1-9][0-9]{0,18}$/);
const claimSchema = z.object({
  state: z.literal("ready"),
  id: eventId,
  token: z.string().uuid(),
  user_id: z.string().uuid(),
});
const payloadSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .refine((s) => !/[\r\n]/.test(s)),
  slug: z.string().regex(/^[A-Za-z0-9._~-]+$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  variant_label: z
    .string()
    .max(100)
    .refine((s) => !/[\r\n]/.test(s)),
  old_price: z.number().int().positive().nullable(),
  new_price: z.number().int().positive().nullable(),
  available: z.number().int().positive().nullable(),
});
const startedSchema = z.object({
  state: z.literal("started"),
  id: eventId,
  user_id: z.string().uuid(),
  email: z.string().email().max(254),
  kind: z.enum(["price_drop", "back_in_stock", "low_stock"]),
  payload: payloadSchema,
});
const states = z.object({
  state: z.enum([
    "disabled",
    "quiet_hours",
    "idle",
    "skipped",
    "stale",
    "completed",
    "retry_wait",
    "dead_letter",
    "needs_review",
    "lost",
    "unresolved",
  ]),
});
type Outcome = "accepted" | "suppressed" | "ambiguous";
const settlementSchema = z
  .object({
    state: z.literal("recorded"),
    provider_accepted: z.boolean(),
    inbox_delivered: z.null(),
  })
  .strict();
function verifySettlement(receipt: unknown, outcome: Outcome) {
  const parsed = settlementSchema.safeParse(receipt);
  if (!parsed.success || parsed.data.provider_accepted !== (outcome === "accepted"))
    throw new Error("alert_receipt_unavailable");
}
export type WishlistWorkerDeps = {
  claim(): Promise<unknown>;
  begin(id: string, token: string, userId: string): Promise<unknown>;
  retry(id: string, token: string): Promise<unknown>;
  settle(id: string, token: string, outcome: Outcome, providerId: string | null): Promise<unknown>;
  transport: MarketingTransport;
  secret: string | undefined;
};
function money(cents: number, currency: string) {
  return currency + " " + (cents / 100).toFixed(2);
}
export function buildWishlistMarketingMessage(
  r: z.infer<typeof startedSchema>,
  unsubscribeUrl: string,
) {
  const p = r.payload;
  const title = p.title + (p.variant_label ? " (" + p.variant_label + ")" : "");
  const url = productUrl(p.slug);
  if (!isValidProductUrl(url)) throw new Error("invalid_alert_product_url");
  let subject: string, body: string;
  if (r.kind === "price_drop") {
    if (p.old_price === null || p.new_price === null || p.old_price <= p.new_price)
      throw new Error("invalid_alert_price");
    subject = "Price drop on a saved item";
    body = `${title}: listed price changed from ${money(p.old_price, p.currency)} to ${money(p.new_price, p.currency)}.`;
  } else {
    if (p.available === null || !Number.isSafeInteger(p.available) || p.available <= 0)
      throw new Error("invalid_alert_stock");
    if (r.kind === "low_stock" && p.available >= 10) throw new Error("invalid_alert_stock");
    subject =
      r.kind === "low_stock" ? "Low stock on a saved item" : "A saved item is back in stock";
    body =
      title +
      ": " +
      p.available +
      " sellable unit(s) of " +
      (p.variant_label ? "this variant" : "one variant") +
      " were available at the last check.";
  }
  const detail = body + " Availability and prices may change before checkout.";
  const footer = marketingFooter({
    labels: {
      why: "You enabled alerts for this saved product and opted in to ILWIR marketing email.",
      unsubscribe: "Unsubscribe from marketing emails",
    },
    unsubscribeUrl,
  });
  return {
    subject,
    html: `<div style="font-family:system-ui,sans-serif;max-width:560px;margin:auto;padding:24px"><h1>${escapeCampaignHtml(subject)}</h1><p>${escapeCampaignHtml(detail)}</p><p><a href="${escapeCampaignHtml(url)}">View product</a></p><p><a href="https://ilwirsports.app/wishlist">Manage saved-item alerts</a></p>${footer.html}</div>`,
    text: `${subject}\n\n${detail}\n${url}\nManage saved-item alerts: https://ilwirsports.app/wishlist\n\n${footer.text}`,
  };
}
export async function processWishlistAlert(deps: WishlistWorkerDeps) {
  const raw = await deps.claim();
  const lease = claimSchema.safeParse(raw);
  if (!lease.success) return states.parse(raw);
  const r = lease.data;
  let unsubscribeToken: string, unsubscribeUrl: string;
  try {
    unsubscribeToken = await signUnsubscribeToken({
      userId: r.user_id,
      secret: deps.secret,
      nowMs: Date.now(),
    });
    unsubscribeUrl = unsubscribeUrlFor("https://ilwirsports.app", unsubscribeToken);
  } catch {
    return states.parse(await deps.retry(r.id, r.token));
  }
  let begun: unknown;
  try {
    begun = await deps.begin(r.id, r.token, r.user_id);
  } catch {
    // A lost begin response might already have committed a reservation. Only
    // the DB can decide whether this attempt was pre-start and safe to retry.
    return states.parse(await deps.retry(r.id, r.token));
  }
  const started = startedSchema.safeParse(begun);
  if (!started.success) {
    const state = states.safeParse(begun);
    if (state.success) {
      // Policy/quiet deferral releases the lease in the DB without charging retry budget.
      return state.data;
    }
    const receipt = await deps.settle(r.id, r.token, "ambiguous", null);
    verifySettlement(receipt, "ambiguous");
    return { state: "ambiguous" as const };
  }
  let outcome: Outcome = "ambiguous",
    providerId: string | null = null;
  try {
    if (started.data.id !== r.id || started.data.user_id !== r.user_id)
      throw new Error("alert_lease_mismatch");
    const message = buildWishlistMarketingMessage(started.data, unsubscribeUrl);
    const result = await deps.transport.send({
      ...message,
      to: started.data.email,
      purpose: MARKETING_PURPOSE,
      label: "marketing:wishlist",
      unsubscribeToken,
      headers: marketingMailHeaders(unsubscribeUrl),
      idempotencyKey: "wishlist:v2:" + r.id + ":" + r.user_id,
    });
    if (result.sent && result.messageId && result.messageId.length <= 240) {
      outcome = "accepted";
      providerId = result.messageId;
    } else if (!result.sent) outcome = "suppressed";
  } catch {
    /* Network uncertainty is terminal, never an automatic resend. */
  }
  const receipt = await deps.settle(r.id, r.token, outcome, providerId);
  verifySettlement(receipt, outcome);
  return { state: outcome, provider_accepted: outcome === "accepted", inbox_delivered: null };
}
export interface DrainResult {
  events: number;
  sent: number;
  skipped: number;
  failed: number;
  ambiguous: number;
  state: string;
  basis: "events_are_steps_sent_is_provider_acceptance";
  inbox_delivered: null;
}
export async function drainWishlistAlerts(limit = 3): Promise<DrainResult> {
  const out: DrainResult = {
    events: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    ambiguous: 0,
    state: "idle",
    basis: "events_are_steps_sent_is_provider_acceptance",
    inbox_delivered: null,
  };
  if (process.env.ILWIR_OMNI_WISHLIST_ALERTS_ENABLED !== "1") return { ...out, state: "disabled" };
  if (
    !process.env.LOVABLE_API_KEY ||
    !process.env.SIGNED_ACTION_SECRET ||
    process.env.SIGNED_ACTION_SECRET.length < 32
  )
    return { ...out, state: "provider_unavailable", failed: 1 };
  const required = async (p: PromiseLike<{ data: unknown; error: unknown }>) => {
    const r = await p;
    if (r.error || !r.data) throw new Error("alert_database_unavailable");
    return r.data;
  };
  const deps: WishlistWorkerDeps = {
    secret: process.env.SIGNED_ACTION_SECRET,
    transport: marketingTransport,
    claim: () => required(promotionRpc("omni_wishlist_alert_claim", {})),
    begin: (id, token, userId) =>
      required(
        promotionRpc("omni_wishlist_alert_begin", { p_id: id, p_token: token, p_user: userId }),
      ),
    retry: (id, token) =>
      required(promotionRpc("omni_wishlist_alert_retry", { p_id: id, p_token: token })),
    settle: (id, token, outcome, providerId) =>
      required(
        promotionRpc("omni_wishlist_alert_settle", {
          p_id: id,
          p_token: token,
          p_outcome: outcome,
          p_provider_id: providerId,
        }),
      ),
  };
  for (
    let i = 0;
    i < Math.min(3, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 1));
    i++
  ) {
    try {
      const r = await processWishlistAlert(deps);
      out.state = r.state;
      if (["idle", "disabled", "quiet_hours"].includes(r.state)) break;
      out.events++;
      if (r.state === "accepted") out.sent++;
      else if (["skipped", "suppressed", "stale"].includes(r.state)) out.skipped++;
      else if (["ambiguous", "needs_review"].includes(r.state)) {
        out.ambiguous++;
        out.failed++;
      } else if (["retry_wait", "dead_letter", "unresolved", "lost"].includes(r.state))
        out.failed++;
      if (
        ["ambiguous", "needs_review", "retry_wait", "dead_letter", "unresolved", "lost"].includes(
          r.state,
        )
      )
        break;
    } catch {
      out.failed++;
      out.state = "receipt_unavailable";
      break;
    }
  }
  return out;
}
