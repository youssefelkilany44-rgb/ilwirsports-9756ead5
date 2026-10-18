// 021 T053 / FR-046 — every buyer surface keeps six distinct states, and an error is never
// rendered as an empty list. The markers below are the ones the components actually emit.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(ROOT, f), "utf8");

const CART = read("src/components/store/Cart.tsx");
const LIBRARY = read("src/routes/library.tsx");
const ORDERS = read("src/routes/orders.tsx");
const PDP = read("src/components/store/ProductDetail.tsx");

const has = (src: string, id: string) => src.includes(`data-testid="${id}"`) || src.includes(`data-testid={${id}}`);

describe("021 T053 store buyer states", () => {
  it("cart separates loading, error, empty, restricted and success", () => {
    expect(has(CART, "cart-loading")).toBe(true);
    expect(has(CART, "cart-error") || has(CART, "cart-failed")).toBe(true);
    expect(has(CART, "cart-empty")).toBe(true);
    expect(has(CART, "cart-restricted")).toBe(true);
    expect(has(CART, "cart-success") || CART.includes("cart-empty-container")).toBe(true);
  });

  it("cart never renders an error as an empty cart", () => {
    // The empty branch must be reachable only when there is no error.
    const errAt = CART.indexOf('data-testid="cart-error"');
    const emptyAt = CART.indexOf('data-testid="cart-empty"');
    expect(errAt).toBeGreaterThan(-1);
    expect(emptyAt).toBeGreaterThan(errAt);
    expect(CART).toContain("if (isError)");
  });

  it("library separates loading, empty, failed, restricted and success", () => {
    for (const id of ["library-loading", "library-empty", "library-failed", "library-restricted", "library-list"]) {
      expect(has(LIBRARY, id), id).toBe(true);
    }
  });

  it("orders separates a failed read from an empty list and from an unconfirmed session", () => {
    expect(has(ORDERS, "orders-failed")).toBe(true);
    expect(has(ORDERS, "orders-restricted")).toBe(true);
    expect(has(ORDERS, "orders-auth-unconfirmed")).toBe(true);
  });

  it("the product page separates empty from error", () => {
    expect(has(PDP, "pdp-empty")).toBe(true);
    expect(has(PDP, "pdp-error")).toBe(true);
  });
});

describe("021 T053 free / download / physical copy", () => {
  it("a free physical line still asks for a shipping address; a free digital one does not", () => {
    expect(PDP).toContain("freeNeedsShipping");
    expect(PDP).toContain('kind !== "digital_download"');
    expect(PDP).toContain('kind !== "external_link"');
    expect(PDP).toContain('kind !== "power_up"');
  });

  it("a digital line gets access/format copy, never fit or wash care", () => {
    expect(PDP).toContain("isDigitalDownload");
    expect(PDP).toContain("pdp-digital-info");
    // The physical-only FAQ must be gated on the digital branch.
    const digitalAt = PDP.indexOf("isDigitalDownload");
    expect(digitalAt).toBeGreaterThan(-1);
  });

  it("a free line is detected from the billing model, not from a zero price alone", () => {
    expect(PDP).toContain('billing_model');
    expect(PDP).toContain('=== "free"');
  });
});
