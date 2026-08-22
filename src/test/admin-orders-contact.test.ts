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
