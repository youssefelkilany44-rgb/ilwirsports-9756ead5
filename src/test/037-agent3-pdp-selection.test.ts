import { expect, it } from "vitest";
import { productSelectionAttention } from "@/lib/store-pdp-selection";

const base = {
  variantCount: 3, variantId: "size-m", kitEnabled: true, hasPrintingMode: true,
  values: {} as Record<string, string>, inputsValid: false, quoteFailed: false,
};
it("A26 demands explicit size even when the UI has a fallback variant", () => {
  expect(productSelectionAttention({ ...base, variantId: null, inputsValid: true })).toBe("size");
});
it("A26 guides to the printing choice with no invisible purchase", () => {
  expect(productSelectionAttention(base)).toBe("printing");
});
it("A26 requests a name and number only for their selected mode", () => {
  expect(productSelectionAttention({ ...base, values: { personalization_mode: "name_number" } })).toBe("name");
  expect(productSelectionAttention({ ...base, values: { personalization_mode: "name_number", printed_name: "ALI" } })).toBe("number");
  expect(productSelectionAttention({ ...base, values: { personalization_mode: "number_only" } })).toBe("number");
  expect(productSelectionAttention({ ...base, values: { personalization_mode: "standard" } })).toBe("details");
});
it("A26 quote retry is separate from required inputs and never invents a price", () => {
  expect(productSelectionAttention({ ...base, inputsValid: true, quoteFailed: true })).toBe("quote");
  expect(productSelectionAttention({ ...base, inputsValid: true, quoteFailed: false })).toBeNull();
});
it("A26 handles products with no customization without forcing print", () => {
  expect(productSelectionAttention({ ...base, variantCount: 1, variantId: null, kitEnabled: false })).toBeNull();
});
it("A26 generic input forms show neutral field guidance", () => {
  expect(productSelectionAttention({ ...base, hasPrintingMode: false })).toBe("details");
});
