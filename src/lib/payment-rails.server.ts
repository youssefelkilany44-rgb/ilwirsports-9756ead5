import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  DEFAULT_PAYMENT_DOMAIN_RULES,
  PAYMENT_RAILS,
  HITPAY_ONLY_LOCKED_DOMAINS,
  type PaymentDomain,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";
import * as hitpayRuntime from "@/lib/hitpay-runtime.server";

function checkRailEnabled(
  settings: Awaited<ReturnType<typeof hitpayRuntime.resolvePaymentRailSettings>>,
  domain: PaymentDomain,
  rail: PaymentRail,
): boolean {
  if (typeof hitpayRuntime.railEnabled === "function") {
    return hitpayRuntime.railEnabled(settings, domain, rail);
  }
  if ((HITPAY_ONLY_LOCKED_DOMAINS as readonly string[]).includes(domain)) {
    return rail === "hitpay" && settings.hitpayReady;
  }
  const rules = settings.domainRules?.[domain] ?? DEFAULT_PAYMENT_DOMAIN_RULES[domain];
  const ready =
    rail === "hitpay"
      ? settings.hitpayReady
      : rail === "whatsapp"
        ? settings.whatsappReady
        : settings.duitnowReady;
  return ready && rules[rail] === true;
}

async function loadRailSettings() {
  if (typeof hitpayRuntime.resolvePaymentRailSettings === "function") {
    return hitpayRuntime.resolvePaymentRailSettings();
  }
  return {
    hitpayEnabled: true,
    whatsappEnabled: false,
    duitnowEnabled: false,
    hitpayReady: true,
    whatsappReady: false,
    duitnowReady: false,
    whatsappNumber: null,
    duitnowQrImageUrl: null,
    duitnowAccountName: null,
    duitnowAccountNumber: null,
    domainRules: DEFAULT_PAYMENT_DOMAIN_RULES,
  };
}

export const CheckoutDomainSchema = z.enum([
  "store",
  "memberships",
  "boosts",
  "flex_league",
  "team_league",
]);
export type CheckoutDomain = z.infer<typeof CheckoutDomainSchema>;

export const CheckoutItemSchema = z
  .object({
    product_id: z.string().uuid().optional(),
    variant_id: z.string().uuid().optional(),
    quantity: z.number().int().min(1).max(100).default(1),
  })
  .strict();

export const ResolveCheckoutRailsInputSchema = z
  .object({
    domain: CheckoutDomainSchema,
    items: z.array(CheckoutItemSchema).max(50).optional().default([]),
  })
  .strict();

export type ResolveCheckoutRailsInput = z.input<typeof ResolveCheckoutRailsInputSchema>;

export type CheckoutLimitingItem = {
  product_id: string;
  title: string;
  rails: PaymentRail[];
};

export type ResolvedCheckoutRails = {
  rails: PaymentRail[];
  limited_by: CheckoutLimitingItem[];
  free: boolean;
};

function parseProductRails(
  raw: unknown,
  productKind: string | null | undefined,
): Record<PaymentRail, boolean> {
  if (productKind === "power_up") {
    return { hitpay: true, whatsapp: false, duitnow: false };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { hitpay: true, whatsapp: true, duitnow: true };
  }
  const rec = raw as Record<string, unknown>;
  return {
    hitpay: typeof rec.hitpay === "boolean" ? rec.hitpay : true,
    whatsapp: typeof rec.whatsapp === "boolean" ? rec.whatsapp : true,
    duitnow: typeof rec.duitnow === "boolean" ? rec.duitnow : true,
  };
}

/**
 * Spec 028 T102 + T112 (Amendments A1 & A2):
 * Server-side effective payment rail resolver.
 * - `memberships` and `boosts` are locked to HitPay only (D8 narrowed in A2).
 * - `flex_league` and `team_league` use standalone domain switches across all 3 rails (A2).
 * - `store` intersects global ready ∩ `domain_rules.store` ∩ each paid item's `products.payment_rails`.
 * - Free carts (`total === 0` with ≥ 1 item) return `{ rails: [], limited_by: [], free: true }` (D13).
 */
export async function resolveCheckoutRails(
  rawInput: ResolveCheckoutRailsInput,
): Promise<ResolvedCheckoutRails> {
  const parsed = ResolveCheckoutRailsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Error(
      `[invalid_input] ${parsed.error.issues[0]?.message ?? "Invalid checkout rail input"} — pass { domain, items }`,
    );
  }
  const { domain, items } = parsed.data;
  const settings = await loadRailSettings();

  if ((HITPAY_ONLY_LOCKED_DOMAINS as readonly string[]).includes(domain)) {
    return {
      rails: settings.hitpayReady ? ["hitpay"] : [],
      limited_by: [],
      free: false,
    };
  }

  if (domain === "flex_league" || domain === "team_league") {
    return {
      rails: PAYMENT_RAILS.filter((r) => checkRailEnabled(settings, domain, r)),
      limited_by: [],
      free: false,
    };
  }

  // Domain === "store"
  const storeBaseRails = PAYMENT_RAILS.filter((r) => checkRailEnabled(settings, "store", r));
  if (items.length === 0) {
    return { rails: storeBaseRails, limited_by: [], free: false };
  }

  const variantIds = Array.from(
    new Set(items.map((i) => i.variant_id).filter((v): v is string => Boolean(v))),
  );
  const directProductIds = new Set(
    items.map((i) => i.product_id).filter((v): v is string => Boolean(v)),
  );
  const variantPriceMap = new Map<string, { productId: string; priceCents: number | null }>();

  if (variantIds.length > 0) {
    const { data: variants, error } = await supabaseAdmin
      .from("product_variants")
      .select("id, product_id, price_cents")
      .in("id", variantIds);
    if (error) throw new Error(`[rail_resolution_failed] ${error.message} — retry checkout`);
    for (const v of variants ?? []) {
      if (v?.id && v?.product_id) {
        directProductIds.add(String(v.product_id));
        variantPriceMap.set(String(v.id), {
          productId: String(v.product_id),
          priceCents: typeof v.price_cents === "number" ? v.price_cents : null,
        });
      }
    }
    if (variantIds.some((id) => !variantPriceMap.has(id))) {
      throw new Error("[rail_resolution_failed] An order variant is unavailable — refresh checkout");
    }
  }

  const allProductIds = Array.from(directProductIds);
  if (allProductIds.length === 0) {
    throw new Error("[rail_resolution_failed] An order item has no product — refresh checkout");
  }

  const withRails = await (supabaseAdmin as any)
    .from("products")
    .select("id, title, price_cents, product_kind, payment_rails")
    .in("id", allProductIds);
  if (withRails.error) {
    throw new Error(`[rail_resolution_failed] ${withRails.error.message} — retry checkout`);
  }
  const productRows = (withRails.data ?? []) as Array<Record<string, unknown>>;

  const productById = new Map<string, Record<string, unknown>>();
  for (const p of productRows) {
    productById.set(String(p.id), p);
  }

  let totalCents = 0;
  const paidProductIds = new Set<string>();
  for (const line of items) {
    const vInfo = line.variant_id ? variantPriceMap.get(line.variant_id) : undefined;
    const pid = line.product_id ?? vInfo?.productId;
    if (!pid || (vInfo && line.product_id && line.product_id !== vInfo.productId)) {
      throw new Error("[rail_resolution_failed] An order item has an invalid product — refresh checkout");
    }
    const prod = productById.get(pid);
    if (!prod) throw new Error("[rail_resolution_failed] An order product is unavailable — refresh checkout");
    const unitCents =
      vInfo?.priceCents != null ? vInfo.priceCents : Number(prod.price_cents);
    if (!Number.isSafeInteger(unitCents) || unitCents < 0 || (prod.price_cents == null && vInfo?.priceCents == null)) {
      throw new Error("[rail_resolution_failed] An order item price is unavailable — refresh checkout");
    }
    const lineCents = unitCents * line.quantity;
    totalCents += lineCents;
    if (unitCents > 0) paidProductIds.add(pid);
  }

  if (totalCents === 0 && productById.size > 0) {
    return { rails: [], limited_by: [], free: true };
  }

  let intersection = [...storeBaseRails];
  const limited_by: CheckoutLimitingItem[] = [];

  for (const pid of paidProductIds) {
    const prod = productById.get(pid);
    if (!prod) continue;
    const flags = parseProductRails(prod.payment_rails, prod.product_kind as string | null);
    const itemAllowed = PAYMENT_RAILS.filter((r) => flags[r]);
    const restrictsStore = storeBaseRails.some((r) => !flags[r]);
    if (restrictsStore) {
      limited_by.push({
        product_id: pid,
        title: String(prod.title ?? "Product"),
        rails: itemAllowed,
      });
    }
    intersection = intersection.filter((r) => flags[r]);
  }

  return {
    rails: intersection,
    limited_by,
    free: false,
  };
}

export async function assertCheckoutRailAllowed(input: {
  domain: CheckoutDomain;
  rail: PaymentRail;
  items?: Array<{ product_id?: string; variant_id?: string; quantity: number }>;
}): Promise<ResolvedCheckoutRails> {
  const resolved = await resolveCheckoutRails({
    domain: input.domain,
    items: input.items ?? [],
  });
  if (resolved.free) {
    throw new Error(
      "[rail_not_allowed_for_domain] Free items do not use a payment rail — claim the item directly",
    );
  }
  if (input.domain === "store" && resolved.rails.length === 0 && resolved.limited_by.length > 0) {
    const titles = resolved.limited_by.map((l) => l.title).join(", ");
    throw new Error(
      `[no_common_payment_rail] Cart items (${titles}) do not share an enabled payment method — split your order to pay separately`,
    );
  }
  if (!resolved.rails.includes(input.rail)) {
    if (input.rail === "duitnow") {
      throw new Error(
        `[rail_not_allowed_for_domain] DuitNow payments are currently disabled for ${input.domain} — choose another payment method`,
      );
    }
    throw new Error(
      `[rail_not_allowed_for_domain] ${input.rail} is not available for ${input.domain} — choose an enabled payment method`,
    );
  }
  return resolved;
}

/**
 * Inspects an existing `orders` row (`order_entitlements` + `order_items`) so
 * order-level payment endpoints (`startQuotedStorePayment`, `submitDuitNowProof`)
 * enforce the exact domain (`store` | `flex_league` | `team_league`) and item rails.
 */
export async function assertOrderRailAllowed(
  orderId: string,
  rail: PaymentRail,
): Promise<{ domain: CheckoutDomain; resolved: ResolvedCheckoutRails }> {
  const { data: binding, error: bindingError } = await (supabaseAdmin as any)
    .from("order_entitlements").select("kind").eq("order_id", orderId).maybeSingle();
  if (bindingError) throw new Error(`[rail_resolution_failed] ${bindingError.message} — retry checkout`);

  const kind = String((binding as { kind?: string } | null)?.kind ?? "");
  if (kind === "flex_entry") {
    const resolved = await assertCheckoutRailAllowed({ domain: "flex_league", rail });
    return { domain: "flex_league", resolved };
  }
  if (kind === "league_entry" || kind === "tournament_entry") {
    const resolved = await assertCheckoutRailAllowed({ domain: "team_league", rail });
    return { domain: "team_league", resolved };
  }
  if (binding) throw new Error("[rail_resolution_failed] Unsupported order entitlement");

  const { data: orderItems, error: itemsError } = await (supabaseAdmin as any)
    .from("order_items").select("variant_id, quantity").eq("order_id", orderId);
  if (itemsError) throw new Error(`[rail_resolution_failed] ${itemsError.message} — retry checkout`);
  if (!Array.isArray(orderItems) || orderItems.length === 0 || orderItems.some(
    (item: any) => typeof item?.variant_id !== "string" || !Number.isInteger(item.quantity) || item.quantity < 1,
  )) throw new Error("[rail_resolution_failed] Order items are unavailable — refresh checkout");

  const items = (orderItems ?? [])
    .map((i: any) => ({
      variant_id: String(i.variant_id),
      quantity: Number(i.quantity),
    }));

  const resolved = await assertCheckoutRailAllowed({
    domain: "store",
    rail,
    items,
  });
  return { domain: "store", resolved };
}
