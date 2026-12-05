import { describe, expect, it } from "vitest";
import { resolveHitpayReference } from "@/lib/hitpay-reference";

const ORDER = "2290a401-9637-43bb-b920-57e4aff9df0d";

describe("resolveHitpayReference", () => {
  it("prefers the top-level reference_number", () => {
    expect(resolveHitpayReference({ reference_number: ORDER })).toBe(ORDER);
  });
  it("falls back to top-level reference", () => {
    expect(resolveHitpayReference({ reference: ORDER })).toBe(ORDER);
  });
  it("reads the nested payment_request JSON string (real sandbox refund webhook shape)", () => {
    const payload = {
      id: "a362fd1b-df28-44f8-893c-34fa7fd7ec2c",
      status: "refunded",
      order_id: "",
      payment_request: JSON.stringify({ id: "a362fd09", reference_number: ORDER }),
    };
    expect(resolveHitpayReference(payload)).toBe(ORDER);
  });
  it("reads a nested payment_request object", () => {
    expect(resolveHitpayReference({ payment_request: { reference_number: ORDER } })).toBe(ORDER);
  });
  it("does not use the empty order_id field and returns null when absent or malformed", () => {
    expect(resolveHitpayReference({ order_id: "" })).toBeNull();
    expect(resolveHitpayReference({ payment_request: "{not json" })).toBeNull();
    expect(resolveHitpayReference({})).toBeNull();
  });
});
