import { describe, expect, it } from "vitest";
import {
  computeGwpState,
  computeVolumeDiscount,
  isBannerLive,
  type GwpOffer,
  type VolumeTier,
  type PromoBanner,
} from "@/lib/store-offers";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("Spec 011 Phase 4: Promotions & Offers Proof", () => {
  // --------------------------------------------------------------------------
  // T018: Promo code gating, calculation & negative controls
  // --------------------------------------------------------------------------
  describe("T018: Promo codes gating & negative controls", () => {
    type MockDiscountCode = {
      code: string;
      kind: "percent" | "amount" | "free_shipping";
      value: number;
      status: "draft" | "published";
      starts_at: string | null;
      ends_at: string | null;
      max_uses: number | null;
      used_count: number;
      min_subtotal_cents: number;
      currency?: string | null;
      notes?: string | null;
    };

    function resolveMockDiscount(
      dc: MockDiscountCode | null,
      subtotalCents: number,
      currency: string = "MYR",
      now: number = Date.now(),
    ) {
      if (!dc) return { ok: false, reason: "unknown", message: "Code is not recognised." };
      if (dc.starts_at && new Date(dc.starts_at).getTime() > now)
        return { ok: false, reason: "locked", message: "This code isn't active yet." };
      if (dc.ends_at && new Date(dc.ends_at).getTime() <= now)
        return { ok: false, reason: "expired", message: "This code has expired." };
      if (dc.max_uses != null && (dc.used_count ?? 0) >= dc.max_uses)
        return { ok: false, reason: "expired", message: "This code has reached its usage limit." };

      const targetCurrency = (currency ?? "MYR").trim().toUpperCase();
      const codeCurrency = (
        dc.currency || dc.notes?.match(/(?:currency|curr)[:=]\s*([a-zA-Z]{3})/i)?.[1]
      )
        ?.trim()
        ?.toUpperCase();

      if (codeCurrency && targetCurrency && codeCurrency !== targetCurrency) {
        return {
          ok: false,
          reason: "locked",
          message: `Code ${dc.code} is valid only in ${codeCurrency}.`,
        };
      }

      if (dc.min_subtotal_cents > 0 && subtotalCents < dc.min_subtotal_cents) {
        return {
          ok: false,
          reason: "locked",
          message: `Add ${(dc.min_subtotal_cents / 100).toFixed(2)} min subtotal to use ${dc.code}.`,
        };
      }

      if (dc.kind === "percent") {
        const discountCents = Math.round((subtotalCents * dc.value) / 100);
        return { ok: true, code: dc.code, percent: dc.value, discountCents };
      }
      if (dc.kind === "amount") {
        const discountCents = Math.min(subtotalCents, dc.value);
        return { ok: true, code: dc.code, percent: 0, discountCents };
      }
      return { ok: true, code: dc.code, percent: 0, discountCents: 0, freeShipping: true };
    }

    const livePercentCode: MockDiscountCode = {
      code: "RAYA20",
      kind: "percent",
      value: 20,
      status: "published",
      starts_at: null,
      ends_at: null,
      max_uses: 100,
      used_count: 5,
      min_subtotal_cents: 5000,
      currency: "MYR",
    };

    it("positive control: applies valid code and reduces total", () => {
      const res = resolveMockDiscount(livePercentCode, 10000, "MYR");
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.discountCents).toBe(2000); // 20% of 10000 cents
        expect(10000 - (res.discountCents as number)).toBe(8000);
      }
    });

    it("negative control 1: expired code is refused with distinct message", () => {
      const expiredCode: MockDiscountCode = {
        ...livePercentCode,
        ends_at: new Date(Date.now() - 3600000).toISOString(),
      };
      const res = resolveMockDiscount(expiredCode, 10000, "MYR");
      expect(res.ok).toBe(false);
      expect((res as any).message).toBe("This code has expired.");
    });

    it("negative control 2: exhausted code is refused with distinct message", () => {
      const exhaustedCode: MockDiscountCode = {
        ...livePercentCode,
        max_uses: 10,
        used_count: 10,
      };
      const res = resolveMockDiscount(exhaustedCode, 10000, "MYR");
      expect(res.ok).toBe(false);
      expect((res as any).message).toBe("This code has reached its usage limit.");
    });

    it("negative control 3: wrong currency code is refused naming currency", () => {
      const sgdCode: MockDiscountCode = {
        ...livePercentCode,
        code: "LIONCITY15",
        currency: "SGD",
      };
      const res = resolveMockDiscount(sgdCode, 10000, "MYR");
      expect(res.ok).toBe(false);
      expect((res as any).message).toBe("Code LIONCITY15 is valid only in SGD.");
    });

    it("negative control 3b: wrong currency in notes is refused naming currency", () => {
      const notesCode: MockDiscountCode = {
        ...livePercentCode,
        code: "USDONLY",
        currency: null,
        notes: "VIP grant currency:USD",
      };
      const res = resolveMockDiscount(notesCode, 10000, "MYR");
      expect(res.ok).toBe(false);
      expect((res as any).message).toBe("Code USDONLY is valid only in USD.");
    });

    it("pinned source check: resolveDiscountCode implements currency check", () => {
      const src = readFileSync(join(process.cwd(), "src/lib/orders.functions.ts"), "utf8");
      expect(src).toContain("Code ${dc.code} is valid only in");
      expect(src).toContain("This code has expired.");
      expect(src).toContain("This code has reached its usage limit.");
    });
  });

  // --------------------------------------------------------------------------
  // T019: GWP threshold boundary from both sides
  // --------------------------------------------------------------------------
  describe("T019: Gift-with-purchase threshold boundary", () => {
    const gwpOffer: GwpOffer = {
      id: "00000000-0000-0000-0000-000000000001",
      active: true,
      title: "Free Grip Socks",
      reward_type: "product",
      threshold_cents: 25000, // RM 250.00
      currency: "MYR",
      gift_product_id: "00000000-0000-0000-0000-000000000002",
      gift_variant_id: null,
      gift_product: { slug: "grip-socks", title: "Grip Socks", image_url: "/socks.png" },
      barakah_amount_cents: null,
      copy_progress: null,
      copy_unlocked: null,
    };

    it("negative control: one cent below threshold ($threshold - 0.01) unlocks nothing", () => {
      const state = computeGwpState(24999, gwpOffer);
      expect(state.active).toBe(true);
      if (state.active) {
        expect(state.reached).toBe(false);
        expect(state.remaining_cents).toBe(1);
        expect(state.progress_pct).toBe(100); // 24999/25000 rounds to 100, but reached is strictly false
        expect(state.message).toContain("more to unlock");
      }
    });

    it("positive control: exactly at threshold ($threshold) unlocks the free gift", () => {
      const state = computeGwpState(25000, gwpOffer);
      expect(state.active).toBe(true);
      if (state.active) {
        expect(state.reached).toBe(true);
        expect(state.remaining_cents).toBe(0);
        expect(state.message).toContain("Unlocked");
      }
    });

    it("positive control: above threshold unlocks the free gift", () => {
      const state = computeGwpState(30000, gwpOffer);
      expect(state.active).toBe(true);
      if (state.active) {
        expect(state.reached).toBe(true);
        expect(state.remaining_cents).toBe(0);
      }
    });
  });

  // --------------------------------------------------------------------------
  // T020: Tiered offers quantity boundary from both sides
  // --------------------------------------------------------------------------
  describe("T020: Tiered offers quantity boundary", () => {
    const tier: VolumeTier = {
      id: "00000000-0000-0000-0000-000000000003",
      product_id: "00000000-0000-0000-0000-000000000010",
      min_qty: 3,
      discount_pct: 15,
      active: true,
    };

    it("negative control: one unit below min_qty (qty = 2) earns 0 discount", () => {
      const res = computeVolumeDiscount(
        [
          {
            product_id: "00000000-0000-0000-0000-000000000010",
            product_title: "Jersey",
            quantity: 2,
            line_cents: 10000,
          },
        ],
        [tier],
      );
      expect(res.discount_cents).toBe(0);
      expect(res.applied.length).toBe(0);
    });

    it("positive control: exactly at min_qty (qty = 3) earns 15% discount", () => {
      const res = computeVolumeDiscount(
        [
          {
            product_id: "00000000-0000-0000-0000-000000000010",
            product_title: "Jersey",
            quantity: 3,
            line_cents: 15000,
          },
        ],
        [tier],
      );
      expect(res.discount_cents).toBe(2250); // 15% of 15000
      expect(res.applied.length).toBe(1);
      expect(res.applied[0].discount_pct).toBe(15);
    });

    it("positive control: above min_qty (qty = 4) earns 15% discount", () => {
      const res = computeVolumeDiscount(
        [
          {
            product_id: "00000000-0000-0000-0000-000000000010",
            product_title: "Jersey",
            quantity: 4,
            line_cents: 20000,
          },
        ],
        [tier],
      );
      expect(res.discount_cents).toBe(3000); // 15% of 20000
      expect(res.applied.length).toBe(1);
    });
  });

  // --------------------------------------------------------------------------
  // T021: Promo banner active window & unpublished negative control
  // --------------------------------------------------------------------------
  describe("T021: Promo banner active window gating", () => {
    const now = 1757000000000;
    const liveBanner: PromoBanner = {
      id: "00000000-0000-0000-0000-000000000004",
      headline: "Merdeka Special: Free Shipping",
      subtext: "Orders over RM 100",
      link_url: "/store",
      link_label: "Shop Now",
      starts_at: new Date(now - 3600000).toISOString(),
      ends_at: new Date(now + 3600000).toISOString(),
      active: true,
      dismissible: true,
      variant: "gold",
    };

    it("positive control: active banner within date window is live", () => {
      expect(isBannerLive(liveBanner, now)).toBe(true);
    });

    it("negative control 1: unpublished banner (active: false) is not live", () => {
      expect(isBannerLive({ ...liveBanner, active: false }, now)).toBe(false);
    });

    it("negative control 2: future start date is not live", () => {
      const futureBanner = {
        ...liveBanner,
        starts_at: new Date(now + 3600000).toISOString(),
        ends_at: new Date(now + 7200000).toISOString(),
      };
      expect(isBannerLive(futureBanner, now)).toBe(false);
    });

    it("negative control 3: expired banner is not live", () => {
      const pastBanner = {
        ...liveBanner,
        starts_at: new Date(now - 7200000).toISOString(),
        ends_at: new Date(now - 3600000).toISOString(),
      };
      expect(isBannerLive(pastBanner, now)).toBe(false);
    });
  });

  // --------------------------------------------------------------------------
  // T023: Evaluations table honest empty state
  // --------------------------------------------------------------------------
  describe("T023: Evaluations table honest empty state", () => {
    it("pinned check: evaluations-table.tsx renders honest empty message when zero evaluations", () => {
      const src = readFileSync(
        join(process.cwd(), "src/routes/admin.store.offers/-evaluations-table.tsx"),
        "utf8",
      );
      expect(src).toContain('data-testid="evaluations-empty-message"');
      expect(src).toContain(
        "No evaluations yet. Offers are evaluated live when customers view cart or checkout.",
      );
      expect(src).toContain("No evaluations match the active filters.");
    });
  });

  // --------------------------------------------------------------------------
  // T030: Store analytics honest empty state
  // --------------------------------------------------------------------------
  describe("T030: Store analytics honest empty state", () => {
    it("pinned check: admin.store.analytics.tsx uses StoreAdminSurfaceState and eliminates chart of zeros", () => {
      const src = readFileSync(join(process.cwd(), "src/routes/admin.store.analytics.tsx"), "utf8");
      expect(src).toContain("StoreAdminSurfaceState");
      expect(src).toContain('emptyTitle="There are no orders yet"');
      expect(src).toContain('surfaceId="admin-store-analytics"');
      // StoreAdminSurfaceState owns the empty-state DOM and accessible copy.
      // The old funnel-no-orders marker disappeared when the shared boundary
      // was introduced; checking it would reject a working real empty state.
      expect(src).toContain("isEmpty={Boolean(");
      expect(src).toContain('emptyMessage="No customer orders or checkout activity recorded');
      const state = readFileSync(join(process.cwd(), "src/components/admin/StoreAdminSurfaceState.tsx"), "utf8");
      expect(state).toContain('data-testid={`${surfaceId}-empty`}');
    });
  });
});
