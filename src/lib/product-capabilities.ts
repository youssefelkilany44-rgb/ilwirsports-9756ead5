/**
 * Product capabilities (§6 future-proof seam).
 *
 * Every `product_kind` switch in the codebase asks the same two questions:
 * "does this line need a stock gate?" and "does this order need shipping?".
 * This module answers both from product fields in ONE place, so adding a
 * future kind (digital download, service, entitlement, subscription) is a
 * data + single-resolver change — not a hunt across cart/quote/checkout.
 *
 * TODAY (no migration, no behavior change) capabilities derive from the
 * existing fields:
 *   - product_kind: "physical" | "power_up" (legacy compat, DB is free string)
 *   - preorder: boolean (already a separate column)
 *
 * FUTURE (§6 capability columns, migrate only when a real product needs them):
 *   - fulfillment_type: physical | digital | service | entitlement | none
 *   - billing_model: free | one_time | subscription
 *   - inventory_policy: finite | preorder | unlimited | none
 *   - delivery_method: shipping | download | account_unlock | event_access | none
 *   - payment_policy: external_provider | apple_iap | google_play | none
 *   - native_store_product_id: nullable
 * When those columns exist, extend `resolveProductCapabilities` to prefer
 * them and keep the legacy derivation as fallback. Historical orders and the
 * legacy `power_up` / `physical` kinds keep working unchanged.
 *
 * Required future examples and how they resolve once the columns exist:
 *   physical jersey → finite inventory + shipping
 *   preorder jersey → preorder inventory + shipping
 *   free merchandise → one_time/zero-price + shipping
 *   digital download → unlimited/none inventory + download, no shipping
 *   XP/power-up → today: product_kind="power_up" (unchanged)
 *   ILWIR membership → entitlement + subscription (membership rail, not cart)
 *   session/event fee → entitlement + event_access (session rail, not cart)
 *   free product → zero-price line, capability-driven fulfillment
 *
 * SPEC 015 (FR-A01/FR-A02) — the four catalogue kinds are KNOWN kinds with
 * default atom sets (`KIND_DEFAULTS`). A row whose `product_kind` is one of
 * them resolves as "kind defaults, with any declared override atom laid over
 * the top", so a physical jersey with only `billing_model='free'` still ships
 * and still stock-gates, and a `digital_download` with no overrides needs no
 * shipping and no stock. A row with an unknown/null kind keeps the original
 * behaviour exactly (declared atoms must state a fulfillment_type, otherwise
 * it is refused / unsupported). This resolver is the ONLY reader of the atom
 * columns; every other module asks it a question.
 */
export type ProductCapabilityInput = {
  product_kind?: string | null;
  preorder?: boolean | null;
  // §6 future columns (optional until migrated):
  fulfillment_type?: string | null;
  billing_model?: string | null;
  inventory_policy?: string | null;
  delivery_method?: string | null;
  // FR-221: named in the module's future-column comment but previously absent.
  payment_policy?: string | null;
};

/** FR-221 — the closed atom sets. An unlisted value is a refusal, not a default. */
export const FULFILLMENT_TYPES = [
  "physical",
  "digital",
  "service",
  "entitlement",
  "bundle",
  "none",
] as const;
export const BILLING_MODELS = ["free", "one_time", "subscription"] as const;
export const INVENTORY_POLICIES = ["finite", "preorder", "unlimited", "none"] as const;
export const DELIVERY_METHODS = [
  "shipping",
  "download",
  "account_unlock",
  "event_access",
  "none",
] as const;
export const PAYMENT_POLICIES = [
  "external_provider",
  "apple_iap",
  "google_play",
  "none",
] as const;

export type ProductCapabilities = {
  /** Kind is recognized by the catalog (unknown kinds are refused, not guessed). */
  supported: boolean;
  /** Line needs stock-gate enforcement (finite sellable units). */
  needsStockGate: boolean;
  /** Order containing this line needs a shipping rate + address. */
  needsShipping: boolean;
  /** Line is visible in the public catalog without membership gating. */
  catalogBypass: boolean;
  /**
   * FR-221/FR-222 — present only when the row declared capability columns.
   * `indeterminate` means a declared atom set was incomplete or contained an
   * unrecognized value; callers must refuse rather than guess.
   */
  billingModel?: (typeof BILLING_MODELS)[number] | "indeterminate";
  paymentPolicy?: (typeof PAYMENT_POLICIES)[number] | "indeterminate";
  deliveryMethod?: (typeof DELIVERY_METHODS)[number] | "indeterminate";
  inventoryPolicy?: (typeof INVENTORY_POLICIES)[number] | "indeterminate";
  fulfillmentType?: (typeof FULFILLMENT_TYPES)[number] | "indeterminate";
  /** True when a declared combination is internally impossible (FR-222). */
  refused?: boolean;
  /** Machine-readable reason when `refused` is true. */
  refusalReason?: string;
};

function member<T extends readonly string[]>(set: T, v: string | null | undefined) {
  return v != null && (set as readonly string[]).includes(v) ? (v as T[number]) : null;
}

/** Spec 015 FR-A01 — the closed set of catalogue kinds (DB CHECK mirrors this).
 *  Store future-proof Phase 2 adds the four named kinds from the 2026-12-07
 *  audit (bundle, preorder, service_event, gift_card), each mapped to the
 *  existing capability atoms. `subscription` stays refused by design
 *  (billing_model_subscription_not_supported). */
export const CATALOGUE_KINDS = [
  "physical",
  "power_up",
  "digital_download",
  "external_link",
  "bundle",
  "preorder",
  "service_event",
  "gift_card",
] as const;
export type CatalogueKind = (typeof CATALOGUE_KINDS)[number];

export function isCatalogueKind(kind: string | null | undefined): kind is CatalogueKind {
  return kind != null && (CATALOGUE_KINDS as readonly string[]).includes(kind);
}

type AtomSet = {
  fulfillment: (typeof FULFILLMENT_TYPES)[number];
  inventory: (typeof INVENTORY_POLICIES)[number];
  delivery: (typeof DELIVERY_METHODS)[number];
  billing: (typeof BILLING_MODELS)[number];
  payment: (typeof PAYMENT_POLICIES)[number];
};

/** Default atoms per catalogue kind. An override is stored only when it differs. */
const KIND_DEFAULTS: Record<CatalogueKind, AtomSet> = {
  physical: {
    fulfillment: "physical", inventory: "finite", delivery: "shipping",
    billing: "one_time", payment: "external_provider",
  },
  power_up: {
    fulfillment: "entitlement", inventory: "none", delivery: "account_unlock",
    billing: "one_time", payment: "external_provider",
  },
  digital_download: {
    fulfillment: "digital", inventory: "none", delivery: "download",
    billing: "one_time", payment: "external_provider",
  },
  external_link: {
    fulfillment: "none", inventory: "none", delivery: "none",
    billing: "one_time", payment: "none",
  },
  bundle: {
    fulfillment: "bundle",
    inventory: "finite",
    delivery: "shipping",
    billing: "one_time",
    payment: "external_provider",
  },
  preorder: {
    fulfillment: "physical",
    inventory: "preorder",
    delivery: "shipping",
    billing: "one_time",
    payment: "external_provider",
  },
  service_event: {
    fulfillment: "service",
    inventory: "none",
    delivery: "event_access",
    billing: "one_time",
    payment: "external_provider",
  },
  gift_card: {
    fulfillment: "entitlement",
    inventory: "none",
    delivery: "account_unlock",
    billing: "one_time",
    payment: "external_provider",
  },
};

/** Which fulfillment atoms a catalogue kind may legitimately resolve to. */
const KIND_ALLOWED_FULFILLMENT: Record<CatalogueKind, readonly string[]> = {
  physical: ["physical", "bundle"],
  power_up: ["entitlement"],
  digital_download: ["digital"],
  external_link: ["none"],
  bundle: ["bundle", "physical"],
  preorder: ["physical", "bundle"],
  service_event: ["service", "entitlement"],
  gift_card: ["entitlement", "digital"],
};

function refusal(
  reason: string,
  atoms: Partial<Record<"fulfillmentType" | "billingModel" | "deliveryMethod" | "inventoryPolicy" | "paymentPolicy", string>>,
): ProductCapabilities {
  return {
    supported: false,
    needsStockGate: false,
    needsShipping: false,
    catalogBypass: false,
    billingModel: (atoms.billingModel as ProductCapabilities["billingModel"]) ?? "indeterminate",
    paymentPolicy: (atoms.paymentPolicy as ProductCapabilities["paymentPolicy"]) ?? "indeterminate",
    deliveryMethod: (atoms.deliveryMethod as ProductCapabilities["deliveryMethod"]) ?? "indeterminate",
    inventoryPolicy: (atoms.inventoryPolicy as ProductCapabilities["inventoryPolicy"]) ?? "indeterminate",
    fulfillmentType: (atoms.fulfillmentType as ProductCapabilities["fulfillmentType"]) ?? "indeterminate",
    refused: true,
    refusalReason: reason,
  };
}

/**
 * Spec 015 — resolve a KNOWN catalogue kind: kind defaults, with any declared
 * override atom laid over the top. A declared atom outside its closed set is a
 * refusal (never a silent default); an override that contradicts the kind is a
 * refusal; `subscription` billing is not a catalogue concept and is refused.
 */
function resolveKnownKind(kind: CatalogueKind, p: ProductCapabilityInput): ProductCapabilities {
  const d = KIND_DEFAULTS[kind];
  const unknown: string[] = [];
  /**
   * Not declared → the kind default. Declared but outside its closed set →
   * `indeterminate` and the atom is named in the refusal. The 014 contract
   * already reports a declared-but-unrecognised atom as `indeterminate`
   * (`product-capabilities-atoms.test.ts`), so this keeps one convention.
   */
  const pick = <T extends readonly string[]>(
    set: T, declared: string | null | undefined, fallback: T[number], name: string,
  ): T[number] | "indeterminate" => {
    if (declared == null) return fallback;
    const m = member(set, declared);
    if (m === null) { unknown.push(name); return "indeterminate"; }
    return m;
  };
  const inventoryDefault =
    kind === "physical" && p.preorder === true ? ("preorder" as const) : d.inventory;
  const fType = pick(FULFILLMENT_TYPES, p.fulfillment_type, d.fulfillment, "fulfillment_type");
  const bModel = pick(BILLING_MODELS, p.billing_model, d.billing, "billing_model");
  const iPolicy = pick(INVENTORY_POLICIES, p.inventory_policy, inventoryDefault, "inventory_policy");
  const dMethod = pick(DELIVERY_METHODS, p.delivery_method, d.delivery, "delivery_method");
  // A free line never touches a payment provider unless the row says otherwise.
  const paymentDefault = bModel === "free" && p.payment_policy == null ? ("none" as const) : d.payment;
  const pPolicy = pick(PAYMENT_POLICIES, p.payment_policy, paymentDefault, "payment_policy");
  const atoms = {
    fulfillmentType: fType, billingModel: bModel, deliveryMethod: dMethod,
    inventoryPolicy: iPolicy, paymentPolicy: pPolicy,
  };

  if (unknown.length > 0) return refusal(`unknown_capability_atom:${unknown.join(",")}`, atoms);
  if (bModel === "subscription") return refusal("billing_model_subscription_not_supported", atoms);

  const contradictory =
    !KIND_ALLOWED_FULFILLMENT[kind].includes(fType) ||
    ((fType === "digital" || fType === "entitlement") && dMethod === "shipping") ||
    ((fType === "physical" || fType === "bundle") && dMethod === "download") ||
    (kind === "digital_download" && dMethod !== "download") ||
    (kind === "external_link" && dMethod !== "none");
  if (contradictory) return refusal("contradictory_capability_combination", atoms);

  return {
    supported: true,
    needsStockGate: iPolicy === "finite",
    needsShipping: dMethod === "shipping",
    catalogBypass: fType === "entitlement",
    billingModel: bModel,
    paymentPolicy: pPolicy,
    deliveryMethod: dMethod,
    inventoryPolicy: iPolicy,
    fulfillmentType: fType,
    refused: false,
  };
}

/**
 * Task contract form: `resolveCapabilities(kind, overrides)`.
 *
 * This is the NEW API and it is explicit about intent: a known catalogue kind
 * always resolves to its full atom set (defaults + overrides), even with no
 * overrides declared. `resolveProductCapabilities` keeps the legacy
 * four-key output for a row that declares nothing, because existing callers
 * depend on that snapshot; this entry point is for callers that want the
 * complete capability shape.
 */
export function resolveCapabilities(
  kind: string | null | undefined,
  overrides?: Omit<ProductCapabilityInput, "product_kind">,
): ProductCapabilities {
  const input: ProductCapabilityInput = { ...(overrides ?? {}), product_kind: kind ?? null };
  if (isCatalogueKind(kind)) return resolveKnownKind(kind, input);
  return resolveProductCapabilities(input);
}

/** The line resolves to "no fulfilment here" (external link): it is never bought in the bag. */
export function isLinkOutOnly(caps: ProductCapabilities): boolean {
  return caps.supported && caps.fulfillmentType === "none";
}

/** The line is delivered as a private download (drives entitlement + no-shipping). */
export function deliversDownload(caps: ProductCapabilities): boolean {
  return caps.supported && caps.deliveryMethod === "download";
}

/** The line is free (`billing_model = free`): it completes through the free-claim rail, never HitPay. */
export function isFreeLine(caps: ProductCapabilities): boolean {
  return caps.supported && caps.billingModel === "free";
}

export function resolveProductCapabilities(
  product: ProductCapabilityInput | null | undefined,
): ProductCapabilities {
  // Future columns win when present; legacy derivation is the fallback.
  const fulfillment = product?.fulfillment_type ?? null;
  const inventory = product?.inventory_policy ?? null;
  const delivery = product?.delivery_method ?? null;
  const billing = product?.billing_model ?? null;
  const payment = product?.payment_policy ?? null;

  const declaresCapabilities =
    fulfillment !== null || inventory !== null || delivery !== null ||
    billing !== null || payment !== null;

  // Spec 015: a KNOWN catalogue kind resolves as kind defaults + declared
  // overrides. The two new kinds always take this path; the two legacy kinds
  // take it only when a row actually declares an override (otherwise they keep
  // their byte-identical four-key legacy output below).
  const kindValue = product?.product_kind ?? null;
  if (isCatalogueKind(kindValue)) {
    // The spec-015+ kinds always take the full resolver path (defaults +
    // overrides); the two legacy kinds keep their four-key legacy output
    // unless the row declares capability atoms.
    const newKind = kindValue !== "physical" && kindValue !== "power_up";
    if (newKind || declaresCapabilities) return resolveKnownKind(kindValue, product ?? {});
  }

  if (declaresCapabilities) {
    const fType = member(FULFILLMENT_TYPES, fulfillment);
    const bModel = member(BILLING_MODELS, billing);
    const iPolicy = member(INVENTORY_POLICIES, inventory);
    const dMethod = member(DELIVERY_METHODS, delivery);
    const pPolicy = member(PAYMENT_POLICIES, payment);

    // FR-222: an unknown value in a DECLARED atom is an explicit refusal.
    const unknownAtoms: string[] = [];
    if (fulfillment !== null && fType === null) unknownAtoms.push("fulfillment_type");
    if (billing !== null && bModel === null) unknownAtoms.push("billing_model");
    if (inventory !== null && iPolicy === null) unknownAtoms.push("inventory_policy");
    if (delivery !== null && dMethod === null) unknownAtoms.push("delivery_method");
    if (payment !== null && pPolicy === null) unknownAtoms.push("payment_policy");

    // A declared row must state its fulfillment type — otherwise the shape of
    // the line is genuinely unknown and must not be guessed.
    if (fType === null) {
      return {
        supported: false,
        needsStockGate: false,
        needsShipping: false,
        catalogBypass: false,
        billingModel: bModel ?? "indeterminate",
        paymentPolicy: pPolicy ?? "indeterminate",
        deliveryMethod: dMethod ?? "indeterminate",
        inventoryPolicy: iPolicy ?? "indeterminate",
        fulfillmentType: "indeterminate",
        refused: true,
        refusalReason:
          unknownAtoms.length > 0
            ? `unknown_capability_atom:${unknownAtoms.join(",")}`
            : "missing_fulfillment_type",
      };
    }

    if (unknownAtoms.length > 0) {
      return {
        supported: false,
        needsStockGate: false,
        needsShipping: false,
        catalogBypass: false,
        billingModel: bModel ?? "indeterminate",
        paymentPolicy: pPolicy ?? "indeterminate",
        deliveryMethod: dMethod ?? "indeterminate",
        inventoryPolicy: iPolicy ?? "indeterminate",
        fulfillmentType: fType,
        refused: true,
        refusalReason: `unknown_capability_atom:${unknownAtoms.join(",")}`,
      };
    }

    // FR-222 negative control, exactly as named: "A `digital_download` may never
    // resolve `requires_shipping: true`." Entitlements are the same shape — an
    // account unlock cannot ship. Deliberately NOT inventing further policy
    // rules beyond these two: anything else would be architecture the task did
    // not specify.
    const contradictory =
      (fType === "digital" && dMethod === "shipping") ||
      (fType === "entitlement" && dMethod === "shipping");
    if (contradictory) {
      return {
        supported: false,
        needsStockGate: false,
        needsShipping: false,
        catalogBypass: false,
        billingModel: bModel ?? "indeterminate",
        paymentPolicy: pPolicy ?? "indeterminate",
        deliveryMethod: dMethod ?? "indeterminate",
        inventoryPolicy: iPolicy ?? "indeterminate",
        fulfillmentType: fType,
        refused: true,
        refusalReason: "contradictory_capability_combination",
      };
    }

    return {
      // A future-typed row is supported iff it declares a valid fulfillment type.
      supported: true,
      needsStockGate: iPolicy === "finite",
      needsShipping: dMethod === "shipping",
      catalogBypass: fType === "entitlement",
      billingModel: bModel ?? "indeterminate",
      paymentPolicy: pPolicy ?? "indeterminate",
      deliveryMethod: dMethod ?? "indeterminate",
      inventoryPolicy: iPolicy ?? "indeterminate",
      fulfillmentType: fType,
      refused: false,
    };
  }

  // Legacy derivation — byte-for-byte the current switch semantics:
  // power_up skips stock + shipping and bypasses catalog visibility;
  // preorder skips the stock gate but still ships; null kind keeps the
  // caller's legacy path (cart stock-checks it, quote does not gate it),
  // so supported=false for null and each caller preserves its null branch.
  //
  // Returns EXACTLY the original four keys. `refused` is intentionally absent
  // rather than `false`, so a legacy row is indistinguishable from the
  // pre-014 resolver — which is what the task's snapshot requirement means.
  const kind = product?.product_kind ?? null;
  const preorder = product?.preorder === true;
  return {
    supported: kind === "physical" || kind === "power_up",
    needsStockGate: kind === "physical" && !preorder,
    needsShipping: kind === "physical",
    catalogBypass: kind === "power_up",
  };
}
