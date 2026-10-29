import { describe, it, expect } from "vitest";
import {
  formatMissingFields,
  gramsToKg,
  needsParcel,
  resolveParcel,
  type ParcelProduct,
} from "@/lib/store/parcel";

const physical = (over: Partial<ParcelProduct> = {}): ParcelProduct => ({
  id: "p1",
  title: "Home Kit",
  slug: "home-kit",
  fulfillment_type: "physical",
  requires_package: false,
  weight_g: 450,
  length_cm: 30,
  width_cm: 20,
  height_cm: 5,
  ...over,
});

describe("needsParcel", () => {
  it("is true for physical goods", () => {
    expect(needsParcel({ fulfillment_type: "physical" })).toBe(true);
  });

  it("is true when requires_package is set, regardless of type", () => {
    expect(needsParcel({ fulfillment_type: "bundle", requires_package: true })).toBe(true);
  });

  it.each(["digital", "service", "entitlement", "bundle", "none", null, undefined])(
    "is false for %s",
    (type) => {
      expect(needsParcel({ fulfillment_type: type as any })).toBe(false);
    },
  );
});

describe("resolveParcel", () => {
  it("uses product defaults when there is no variant", () => {
    const { parcel, missing } = resolveParcel(physical());
    expect(parcel).toEqual({ weight_g: 450, length_cm: 30, width_cm: 20, height_cm: 5 });
    expect(missing).toEqual([]);
  });

  it("lets a variant override one field and inherit the rest", () => {
    const { parcel } = resolveParcel(physical(), { weight_g: 700 });
    expect(parcel?.weight_g).toBe(700);
    expect(parcel?.length_cm).toBe(30);
  });

  it("ignores a zero or negative override and falls back to the product", () => {
    const { parcel } = resolveParcel(physical(), { weight_g: 0, width_cm: -3 });
    expect(parcel?.weight_g).toBe(450);
    expect(parcel?.width_cm).toBe(20);
  });

  it("returns null and lists the missing fields", () => {
    const { parcel, missing } = resolveParcel(
      physical({ weight_g: null, height_cm: null }),
      { length_cm: null },
    );
    expect(parcel).toBeNull();
    expect(missing).toEqual(["weight_g", "height_cm"]);
  });

  it("returns no parcel for non-physical goods", () => {
    const { parcel, missing } = resolveParcel(physical({ fulfillment_type: "digital" }));
    expect(parcel).toBeNull();
    expect(missing).toEqual([]);
  });
});

describe("helpers", () => {
  it("formats missing fields for humans", () => {
    expect(formatMissingFields(["weight_g", "width_cm"])).toBe("Weight, Width");
  });

  it("converts grams to kilograms with 3 decimals", () => {
    expect(gramsToKg(450)).toBe(0.45);
    expect(gramsToKg(1234)).toBe(1.234);
    expect(gramsToKg(1000)).toBe(1);
  });
});
