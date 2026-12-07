/**
 * Spec 015 T011 / FR-A01 / FR-A02 — catalogue kinds + capability overrides.
 *
 * The catalogue kinds are KNOWN and each has a default atom set. A declared override
 * is laid over the defaults; an unknown atom, a contradictory override, or
 * `subscription` billing is a REFUSAL (never a silent default). The legacy
 * two-kind snapshot must stay byte-identical, which
 * `product-capabilities-atoms.test.ts` already pins — this file adds the 015
 * kinds on top.
 */
import { describe, expect, it } from "vitest";
import {
  CATALOGUE_KINDS,
  isCatalogueKind,
  resolveCapabilities,
  resolveProductCapabilities,
  isFreeLine,
  deliversDownload,
  isLinkOutOnly,
} from "@/lib/product-capabilities";

describe("015 FR-A01 — the closed catalogue kind set", () => {
  it("declares exactly the eight kinds the spec names", () => {
    // Four original spec-015 kinds plus the store future-proof Phase 2 kinds
    // (bundle, preorder, service_event, gift_card). The Phase 2 defaults and
    // refusals are pinned in 039-store-product-kinds.test.ts.
    expect([...CATALOGUE_KINDS]).toEqual([
      "physical",
      "power_up",
      "digital_download",
      "external_link",
      "bundle",
      "preorder",
      "service_event",
      "gift_card",
    ]);
  });

  it("recognises the eight kinds and nothing else", () => {
    for (const k of CATALOGUE_KINDS) expect(isCatalogueKind(k)).toBe(true);
    for (const k of ["digital", "free_claim", "service", "teleport_pass", "", null, undefined]) {
      expect(isCatalogueKind(k as never)).toBe(false);
    }
  });
});

describe("015 FR-A02 — kind defaults with no overrides declared", () => {
  it("physical: finite + shipping + one_time, stock-gated", () => {
    expect(resolveCapabilities("physical")).toMatchObject({
      supported: true,
      refused: false,
      needsStockGate: true,
      needsShipping: true,
      catalogBypass: false,
      fulfillmentType: "physical",
      inventoryPolicy: "finite",
      deliveryMethod: "shipping",
      billingModel: "one_time",
      paymentPolicy: "external_provider",
    });
  });

  it("digital_download: no stock gate, no shipping, download delivery", () => {
    expect(resolveCapabilities("digital_download")).toMatchObject({
      supported: true,
      refused: false,
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: false,
      fulfillmentType: "digital",
      inventoryPolicy: "none",
      deliveryMethod: "download",
      paymentPolicy: "external_provider",
    });
  });

  it("power_up: entitlement + account_unlock, bypasses catalog visibility", () => {
    expect(resolveCapabilities("power_up")).toMatchObject({
      supported: true,
      refused: false,
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: true,
      fulfillmentType: "entitlement",
      deliveryMethod: "account_unlock",
    });
  });

  it("external_link: no fulfilment here and no provider (paid elsewhere)", () => {
    expect(resolveCapabilities("external_link")).toMatchObject({
      supported: true,
      refused: false,
      needsStockGate: false,
      needsShipping: false,
      fulfillmentType: "none",
      deliveryMethod: "none",
      paymentPolicy: "none",
    });
  });

  it("a preorder physical row still defaults to preorder inventory (legacy field honoured)", () => {
    const caps = resolveCapabilities("physical", { preorder: true });
    expect(caps.inventoryPolicy).toBe("preorder");
    expect(caps.needsStockGate).toBe(false);
    expect(caps.needsShipping).toBe(true);
  });
});

describe("015 FR-A02 — overrides compose with the kind (free is a policy, not a kind)", () => {
  it("free + physical still ships and still stock-gates", () => {
    const caps = resolveCapabilities("physical", { billing_model: "free" });
    expect(caps).toMatchObject({
      supported: true,
      billingModel: "free",
      needsShipping: true,
      needsStockGate: true,
      // a free line must not be sent to a payment provider
      paymentPolicy: "none",
    });
    expect(isFreeLine(caps)).toBe(true);
  });

  it("free + digital_download still fulfils as a download and never ships", () => {
    const caps = resolveCapabilities("digital_download", { billing_model: "free" });
    expect(caps).toMatchObject({
      supported: true,
      billingModel: "free",
      needsShipping: false,
      needsStockGate: false,
      deliveryMethod: "download",
      paymentPolicy: "none",
    });
    expect(deliversDownload(caps)).toBe(true);
    expect(isFreeLine(caps)).toBe(true);
  });

  it("physical + unlimited inventory drops the stock gate but keeps shipping", () => {
    const caps = resolveCapabilities("physical", { inventory_policy: "unlimited" });
    expect(caps).toMatchObject({
      supported: true,
      needsStockGate: false,
      needsShipping: true,
      inventoryPolicy: "unlimited",
    });
  });

  it("a digital_download may declare an explicit download_limit-free entitlement policy", () => {
    const caps = resolveCapabilities("digital_download", {
      fulfillment_type: "entitlement",
      delivery_method: "account_unlock",
    });
    // digital_download is the download kind; an entitlement override is
    // contradictory and must be refused rather than silently accepted.
    expect(caps.refused).toBe(true);
    expect(caps.supported).toBe(false);
  });
});

describe("015 FR-A02 — refusals are explicit, never a default", () => {
  it("NEGATIVE: an unknown override atom refuses and names the atom", () => {
    const caps = resolveCapabilities("digital_download", { delivery_method: "teleport" });
    expect(caps.refused).toBe(true);
    expect(caps.supported).toBe(false);
    expect(caps.refusalReason).toBe("unknown_capability_atom:delivery_method");
    // The refusal still reports the atoms so the admin UI can explain it.
    expect(caps.deliveryMethod).toBe("indeterminate");
    expect(caps.fulfillmentType).toBe("digital");
  });

  it("NEGATIVE: an unknown kind is refused, never guessed", () => {
    const caps = resolveProductCapabilities({ product_kind: "teleport_pass" });
    expect(caps.supported).toBe(false);
    expect(caps.needsShipping).toBe(false);
    expect(caps.needsStockGate).toBe(false);
  });

  it("NEGATIVE: subscription billing is refused (not a catalogue concept)", () => {
    const caps = resolveCapabilities("digital_download", { billing_model: "subscription" });
    expect(caps.refused).toBe(true);
    expect(caps.supported).toBe(false);
    expect(caps.refusalReason).toBe("billing_model_subscription_not_supported");
  });

  it("NEGATIVE: a digital kind can never be made to ship", () => {
    const caps = resolveCapabilities("digital_download", { delivery_method: "shipping" });
    expect(caps.needsShipping).toBe(false);
    expect(caps.refused).toBe(true);
    expect(caps.refusalReason).toBe("contradictory_capability_combination");
  });

  it("NEGATIVE: a physical kind can never be made to download", () => {
    const caps = resolveCapabilities("physical", { delivery_method: "download" });
    expect(caps.refused).toBe(true);
    expect(caps.refusalReason).toBe("contradictory_capability_combination");
  });

  it("NEGATIVE: external_link is not a shipping or download line", () => {
    expect(resolveCapabilities("external_link", { delivery_method: "shipping" }).refused).toBe(true);
    expect(resolveCapabilities("external_link", { delivery_method: "download" }).refused).toBe(true);
  });
});

describe("015 — small predicates the store screens and quote read", () => {
  it("isFreeLine is true only for a resolved free line", () => {
    expect(isFreeLine(resolveCapabilities("physical", { billing_model: "free" }))).toBe(true);
    expect(isFreeLine(resolveCapabilities("physical"))).toBe(false);
    expect(isFreeLine(resolveProductCapabilities({ product_kind: "teleport_pass" }))).toBe(false);
    // A legacy row carries no billingModel at all → not free.
    expect(isFreeLine(resolveProductCapabilities({ product_kind: "physical" }))).toBe(false);
  });

  it("deliversDownload is true only for the download delivery method", () => {
    expect(deliversDownload(resolveCapabilities("digital_download"))).toBe(true);
    expect(deliversDownload(resolveCapabilities("physical"))).toBe(false);
  });

  it("isLinkOutOnly is true only for the external kind", () => {
    expect(isLinkOutOnly(resolveCapabilities("external_link"))).toBe(true);
    expect(isLinkOutOnly(resolveCapabilities("physical"))).toBe(false);
    expect(isLinkOutOnly(resolveCapabilities("power_up"))).toBe(false);
  });
});

describe("015 — the legacy two-kind snapshot is untouched by the new path", () => {
  it("a legacy physical row (no overrides) still returns exactly four keys", () => {
    const caps = resolveProductCapabilities({ product_kind: "physical", preorder: false });
    expect(caps).toEqual({
      supported: true,
      needsStockGate: true,
      needsShipping: true,
      catalogBypass: false,
    });
    expect(caps.refused).toBeUndefined();
  });

  it("a legacy power_up row still returns exactly four keys", () => {
    expect(resolveProductCapabilities({ product_kind: "power_up" })).toEqual({
      supported: true,
      needsStockGate: false,
      needsShipping: false,
      catalogBypass: true,
    });
  });

  it("a legacy physical row WITH a declared override takes the new path", () => {
    const caps = resolveCapabilities("physical", { billing_model: "free" });
    expect(caps.refused).toBe(false);
    expect(caps.billingModel).toBe("free");
  });
});
