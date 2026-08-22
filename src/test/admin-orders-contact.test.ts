import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Admin order contact is email-first (Shopify/Shopee standard): the shipping
 * phone stays a delivery contact only, never a WhatsApp chat CTA. Guest orders
 * expose a mailto; member orders use the in-app message action.
 */
const listPage = readFileSync("src/routes/admin.orders.tsx", "utf8");
const detailPage = readFileSync("src/routes/admin.orders.$id.tsx", "utf8");

describe("admin orders — email-first customer contact", () => {
  it.each([
    ["orders list", listPage],
    ["order detail", detailPage],
  ])("%s drops the WhatsApp CTA entirely", (_name, src) => {
    expect(src).not.toMatch(/wa\.me/);
    expect(src).not.toMatch(/waLink/);
    expect(src).not.toMatch(/MessageCircle/);
  });

  it.each([
    ["orders list", listPage],
    ["order detail", detailPage],
  ])("%s offers a mailto with the order-scoped subject for guest orders", (_name, src) => {
    expect(src).toContain("mailtoLink(o.guest_email, o.id)");
    expect(src).toMatch(/mailto:\$\{email\}\?subject=\$\{subject\}/);
    expect(src).toContain("ILWIR Order #");
  });
});

describe("admin orders — inline status steppers", () => {
  it("wires the advance/cancel actions to the updateOrderStatus server fn", () => {
    expect(listPage).toContain("updateOrderStatus");
    expect(listPage).toContain("nextOrderAction");
    expect(listPage).toContain("canCancelOrder");
    expect(listPage).toContain("useMutation");
    // refetch the list after a status change
    expect(listPage).toMatch(/invalidateQueries\(\{\s*queryKey:\s*\["admin-orders"\]/);
  });

  it("collects a tracking number in a ship modal before marking shipped", () => {
    expect(listPage).toContain("confirmShip");
    expect(listPage).toMatch(/status:\s*"shipped"/);
    expect(listPage).toContain("tracking_number:");
    expect(listPage).toMatch(/role="dialog"/);
  });

  it("wires an instant search box filtering the list by id/name/email/city", () => {
    expect(listPage).toContain("filterOrders");
    expect(listPage).toContain('type="search"');
    expect(listPage).toMatch(/onChange=\{\(e\) => setQuery\(e\.target\.value\)\}/);
  });

  it("renders status buttons as card siblings, not inside a wrapping anchor", () => {
    // The card maps to a keyed <div> with <button> steppers as siblings of the
    // links — a single <a> wrapping the buttons would be invalid interactive-in-
    // anchor and would swallow the button clicks into navigation.
    expect(listPage).toMatch(/\(o: any\) => \{[\s\S]*const action = nextOrderAction\(o\.status\)/);
    expect(listPage).toContain("onClick={() => advance(o)}");
    expect(listPage).toContain("onClick={() => cancelOrder(o)}");
  });
});
