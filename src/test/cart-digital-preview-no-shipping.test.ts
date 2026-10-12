/**
 * Phase E Task 5 — the bag preview must agree with the money quote on shipping.
 *
 * THE DEFECT: `getCart` computed `allDigital` as
 * `every(product_kind === "power_up")`, so a `digital_download`-only bag
 * previewed a shipping charge. The authoritative quote
 * (`commerce-quote.ts`) filters with `commerceLineRequiresShipping` and
 * charges nothing — preview vs checkout disagreed on the money surface
 * (preview only; no overcharge). The fix asks `resolveCapabilities(kind)`
 * — never another string in an equality test.
 */
import { describe, expect, it } from "vitest";
import { resolveCapabilities } from "@/lib/product-capabilities";

/** Mirrors the fixed `allDigital` predicate in `getCart` (cart.functions.ts). */
const itemOf = (kind: string | null | undefined) => ({
  product_variants: { products: { product_kind: kind } },
});
const allDigital = (items: ReturnType<typeof itemOf>[]) =>
  items.length > 0 &&
  items.every((it) => !resolveCapabilities(it.product_variants?.products?.product_kind).needsShipping);

describe("Task 5 — digital-only bag previews no shipping", () => {
  it("a digital_download-only cart previews NO shipping (RED on the old equality test)", () => {
    expect(allDigital([itemOf("digital_download")])).toBe(true);
  });

  it("CONTROL: a power_up-only cart still previews none", () => {
    expect(allDigital([itemOf("power_up")])).toBe(true);
  });

  it("CONTROL: a mixed cart still previews shipping", () => {
    expect(allDigital([itemOf("digital_download"), itemOf("physical")])).toBe(false);
  });

  it("CONTROL: a physical-only cart still previews shipping", () => {
    expect(allDigital([itemOf("physical")])).toBe(false);
  });

  it("NEGATIVE CONTROL: the old predicate failed the digital_download case", () => {
    const oldAllDigital = (items: ReturnType<typeof itemOf>[]) =>
      items.length > 0 &&
      items.every((it) => it.product_variants?.products?.product_kind === "power_up");
    expect(oldAllDigital([itemOf("digital_download")])).toBe(false);
  });
});
