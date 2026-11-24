import { describe, expect, it } from "vitest";
import {
  evaluateGiftPolicy,
  canBypassGiftStock,
  giftCampaignFieldsSchema,
  selectGiftVariant,
} from "@/lib/store-gift-policy";

const productId = "11111111-1111-4111-8111-111111111111";
const giftId = "22222222-2222-4222-8222-222222222222";
const collectionId = "33333333-3333-4333-8333-333333333333";
const offer = {
  active: true,
  reward_type: "product",
  currency: "MYR",
  threshold_cents: 1200,
  min_quantity: 2,
  trigger_product_ids: [productId],
};
const cart = {
  currency: "MYR",
  tier: "free",
  now: new Date("2026-11-23T10:00:00Z"),
  lines: [{ product_id: productId, collection_id: null, quantity: 2, unit_price_cents: 700 }],
};
describe("Spec037 A09 gift campaign eligibility", () => {
  it("P0 physical gifts cannot use catalogue/preorder/unlimited inventory bypass", () => {
    const bypass = { catalogBypass: true, needsShipping: true, needsStockGate: false };
    expect(canBypassGiftStock("physical", bypass)).toBe(false);
    expect(canBypassGiftStock("physical", { ...bypass, needsShipping: false })).toBe(false);
    expect(canBypassGiftStock(null, bypass)).toBe(false);
    expect(canBypassGiftStock("unrecognized", bypass)).toBe(false);
    expect(canBypassGiftStock("digital_download", { catalogBypass: false,
      needsShipping: false, needsStockGate: false })).toBe(true);
  });

  it("qualifies only verified server-catalogue lines", () => {
    expect(evaluateGiftPolicy(offer, cart)).toMatchObject({
      eligible: true,
      reason: "eligible",
      qualifying_subtotal_cents: 1400,
    });
  });
  it("refuses wrong trigger product", () => {
    expect(
      evaluateGiftPolicy(offer, {
        ...cart,
        lines: [{ ...cart.lines[0], product_id: giftId }],
      }).reason,
    ).toBe("trigger");
  });
  it("supports trigger collections", () => {
    expect(
      evaluateGiftPolicy(
        {
          ...offer,
          trigger_product_ids: [],
          trigger_collection_ids: [collectionId],
        },
        { ...cart, lines: [{ ...cart.lines[0], collection_id: collectionId }] },
      ).eligible,
    ).toBe(true);
  });
  it("refuses missing qualifying quantities", () => {
    expect(
      evaluateGiftPolicy(offer, {
        ...cart,
        lines: [{ ...cart.lines[0], quantity: 1 }],
      }).reason,
    ).toBe("quantity");
  });
  it("refuses insufficient spend independently of quantity", () => {
    expect(
      evaluateGiftPolicy(offer, {
        ...cart,
        lines: [{ ...cart.lines[0], unit_price_cents: 200 }],
      }).reason,
    ).toBe("spend");
  });
  it("applies strict [start,end) campaign window", () => {
    const rule = { ...offer, starts_at: "2026-11-23T11:00:00Z", ends_at: "2026-11-24T00:00:00Z" };
    expect(evaluateGiftPolicy(rule, cart).reason).toBe("not_started");
    expect(
      evaluateGiftPolicy(rule, { ...cart, now: new Date("2026-11-24T00:00:00Z") }).reason,
    ).toBe("ended");
  });
  it("applies member rule, not inferred free access", () => {
    expect(evaluateGiftPolicy({ ...offer, membership_tiers: ["pro"] }, cart).reason).toBe(
      "membership",
    );
    expect(
      evaluateGiftPolicy({ ...offer, membership_tiers: ["pro"] }, { ...cart, tier: "pro" })
        .eligible,
    ).toBe(true);
  });
  it("refuses malformed input before pricing", () => {
    expect(evaluateGiftPolicy({ ...offer, min_quantity: -3 }, cart).reason).toBe(
      "invalid_configuration",
    );
    expect(
      evaluateGiftPolicy(offer, { ...cart, lines: [{ ...cart.lines[0], unit_price_cents: NaN }] })
        .reason,
    ).toBe("invalid_configuration");
  });
  it("keeps retired and disabled offer ineligible", () => {
    expect(evaluateGiftPolicy({ ...offer, active: false }, cart).reason).toBe("inactive");
    expect(evaluateGiftPolicy({ ...offer, reward_type: "barakah" }, cart).reason).toBe(
      "not_product",
    );
  });
  it("validates windows, duplicate IDs, quantity/cap limits", () => {
    expect(
      giftCampaignFieldsSchema.safeParse({
        starts_at: "2026-11-24T00:00:00Z",
        ends_at: "2026-11-23T00:00:00Z",
      }).success,
    ).toBe(false);
    expect(
      giftCampaignFieldsSchema.safeParse({ trigger_product_ids: [productId, productId] }).success,
    ).toBe(false);
    expect(giftCampaignFieldsSchema.safeParse({ campaign_limit: 0 }).success).toBe(false);
    expect(giftCampaignFieldsSchema.safeParse({ gift_quantity: 6 }).success).toBe(false);
  });
});
describe("Spec037 A09 gift selection and stock", () => {
  const variants = [
    { id: "available", stock: 2, reserved: 1 },
    { id: "exhausted", stock: 1, reserved: 1 },
  ];
  it("selects an eligible available variant only", () => {
    expect(
      selectGiftVariant(variants, {
        allowed_ids: [],
        selection_mode: "automatic",
        gift_quantity: 1,
      })?.id,
    ).toBe("available");
  });
  it("refuses exhausted stock and quantity > available", () => {
    expect(
      selectGiftVariant(variants, {
        allowed_ids: ["exhausted"],
        selection_mode: "automatic",
        gift_quantity: 1,
      }),
    ).toBeNull();
    expect(
      selectGiftVariant(variants, {
        allowed_ids: [],
        selection_mode: "automatic",
        gift_quantity: 2,
      }),
    ).toBeNull();
  });
  it("requires explicit customer pick and refuses an invalid selection", () => {
    expect(
      selectGiftVariant(variants, {
        allowed_ids: [],
        selection_mode: "customer",
        gift_quantity: 1,
      }),
    ).toBeNull();
    expect(
      selectGiftVariant(variants, {
        allowed_ids: ["available"],
        selection_mode: "customer",
        selected_id: "exhausted",
        gift_quantity: 1,
      }),
    ).toBeNull();
    expect(
      selectGiftVariant(variants, {
        allowed_ids: ["available"],
        selection_mode: "customer",
        selected_id: "available",
        gift_quantity: 1,
      })?.id,
    ).toBe("available");
  });
  it("honors merchant rotation priority instead of incidental database row order", () => {
    const twoAvailable = [
      { id: "first", stock: 3, reserved: 0 },
      { id: "preferred", stock: 4, reserved: 0 },
    ];
    expect(
      selectGiftVariant(twoAvailable, {
        allowed_ids: ["preferred", "first"],
        selection_mode: "automatic",
        gift_quantity: 1,
      })?.id,
    ).toBe("preferred");
  });
});
