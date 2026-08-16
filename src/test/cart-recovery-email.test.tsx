import { describe, expect, it } from "vitest";
import * as React from "react";
import { render } from "@react-email/components";
import { template as cartRecoveryTemplate, type CartRecoveryProps } from "@/lib/email-templates/cart-recovery";
import { TEMPLATES } from "@/lib/email-templates/registry";

describe("Cart recovery email template", () => {
  const sampleProps: CartRecoveryProps = {
    productTitle: "ILWIR Home Kit 2026",
    cartUrl: "https://ilwirsports.app/cart",
    discountCode: "COMEBACK-9X7K2P",
    discountPct: 5,
    expiryHours: 48,
    unsubscribeUrl: "https://ilwirsports.app/account/notifications",
  };

  it("renders html containing product title, discount code, % off, expiry hours, and cartUrl CTA", async () => {
    const element = React.createElement(cartRecoveryTemplate.component, sampleProps);
    const html = await render(element);

    // Product title & waiting header
    expect(html).toContain("ILWIR Home Kit 2026");
    expect(html).toContain("ILWIR Home Kit 2026 is waiting.");
    expect(html).toContain("Still in your cart");

    // Discount code, % off, and expiry
    expect(html).toContain("COMEBACK-9X7K2P");
    expect(html).toContain("5% off");
    expect(html).toContain("48h");
    expect(html).toContain("48 hours");

    // CTA button with cartUrl
    expect(html).toContain('href="https://ilwirsports.app/cart"');
    expect(html).toContain("Complete your order");

    // Unsubscribe link
    expect(html).toContain('href="https://ilwirsports.app/account/notifications"');
    expect(html).toContain("Manage alerts or unsubscribe");
  });

  it("renders plain text version with core recovery information", async () => {
    const element = React.createElement(cartRecoveryTemplate.component, sampleProps);
    const text = await render(element, { plainText: true });

    expect(text).toContain("ILWIR HOME KIT 2026 IS WAITING.");
    expect(text).toContain("COMEBACK-9X7K2P");
    expect(text).toContain("5% off");
    expect(text).toContain("https://ilwirsports.app/cart");
  });

  it("generates correct subject line with product title and discount percentage", () => {
    const subjectFn = cartRecoveryTemplate.subject as (d: Record<string, any>) => string;
    expect(subjectFn(sampleProps)).toBe("Your ILWIR Home Kit 2026 is waiting — 5% off inside");

    // Fallbacks
    expect(subjectFn({})).toBe("Your ILWIR cart is waiting — 5% off inside");
    expect(subjectFn({ productTitle: "Training Bib", discountPct: 10 })).toBe(
      "Your Training Bib is waiting — 10% off inside",
    );
  });

  it("is properly registered in the TEMPLATES registry", () => {
    expect(TEMPLATES["cart-recovery"]).toBeDefined();
    expect(TEMPLATES["cart-recovery"].component).toBe(cartRecoveryTemplate.component);
    expect(TEMPLATES["cart-recovery"].displayName).toBe("Cart · Recovery offer");
    expect(TEMPLATES["cart-recovery"].previewData).toEqual(
      expect.objectContaining({
        productTitle: "ILWIR Home Kit 2026",
        cartUrl: "https://ilwirsports.app/cart",
        discountPct: 5,
        expiryHours: 48,
      }),
    );
  });

  it("cart-abandonment hook sends templateName 'cart-recovery' with structured templateData", async () => {
    // Read cart-abandonment hook source to verify wiring
    const { readFileSync } = await import("fs");
    const { resolve } = await import("path");
    const hookSrc = readFileSync(
      resolve(__dirname, "../routes/api/public/hooks/cart-abandonment.ts"),
      "utf-8",
    );

    expect(hookSrc).toContain('templateName: "cart-recovery"');
    expect(hookSrc).toContain("productTitle: productLabel");
    expect(hookSrc).toContain('cartUrl: "https://ilwirsports.app/cart"');
    expect(hookSrc).toContain("discountCode: code");
    expect(hookSrc).toContain("discountPct: CODE_PCT");
    expect(hookSrc).toContain("expiryHours: CODE_VALID_HOURS");
    expect(hookSrc).toContain('unsubscribeUrl: "https://ilwirsports.app/account/notifications"');
  });
});
