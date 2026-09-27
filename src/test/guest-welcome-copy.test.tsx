import * as React from "react";
import { render } from "@react-email/render";
import { describe, expect, it } from "vitest";
import GuestWelcome, { template } from "@/lib/email-templates/guest-welcome";

describe("guest welcome paid-order fallback copy", () => {
  it("describes the signed receipt link without promising authentication", async () => {
    const html = await render(
      React.createElement(GuestWelcome, {
        shippingName: "Yusuf",
        magicLink: "https://ilwirsports.app/checkout/success?order_id=order-a&token=token-a",
        secureOrderLink: true,
      }),
    );

    expect(html).toContain("private receipt link");
    expect(html).toContain("View order securely");
    expect(html).not.toContain("activate your account");
    expect(html).not.toContain("Sign in to view order");
    expect(template.subject({ secureOrderLink: true })).toBe(
      "Your ILWIR order is ready to view securely",
    );
  });

  it("instructs expired-receipt recipients to sign in instead", async () => {
    const html = await render(
      React.createElement(GuestWelcome, {
        shippingName: "Yusuf",
        magicLink: "https://ilwirsports.app/login?redirect=%2Forders",
        needsEmailSignIn: true,
      }),
    );

    expect(html).toContain("Sign in on ILWIR with this email");
    expect(html).toContain("Forgot password to set one");
    expect(html).toContain("Sign in to view order");
    expect(html).not.toContain("activate your account");
    expect(template.subject({ needsEmailSignIn: true })).toBe("Sign in to view your ILWIR order");
  });
});
