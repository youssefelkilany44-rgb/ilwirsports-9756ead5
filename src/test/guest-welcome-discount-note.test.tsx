import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

import { GuestWelcomeDiscountNote } from "@/components/store/GuestWelcomeDiscountNote";
import { CommerceQuoteSummary } from "@/components/store/CommerceQuoteSummary";
import { calculateCommerceQuote } from "@/lib/commerce-quote";
import { BENEFIT_LABEL_KEYS } from "@/lib/commerce-benefit-label";

afterEach(cleanup);

/**
 * Welcome discount display (23 Dec 2026 health check: "no welcome discount in
 * cart/checkout"). The 10% first-purchase discount is account-only: the quote
 * resolves eligibility from the signed-in account and the order finalizer
 * refuses a welcome discount on a guest order. So:
 *   - a signed-in new account gets it at ANY quantity (not qty 2/3+), and the
 *     cart/checkout summary shows the row;
 *   - a guest quote never carries it, and the guest cart + guest checkout say
 *     the rule in plain words instead of leaving the shopper guessing.
 */

const SHIPPING = { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" };

function quoteFor(quantity: number, welcomeEligible: boolean) {
  return {
    ...calculateCommerceQuote({
      lines: [
        {
          variant_id: "v1",
          product_id: "p1",
          product_kind: "physical",
          quantity,
          unit_price_cents: 3900,
          currency: "MYR",
          preorder: false,
        },
      ],
      membership: { tier: "free", welcome_eligible: welcomeEligible },
      product_rules: [],
      shipping: SHIPPING,
      tax_cents: 0,
    }),
    quote_hash: "b".repeat(64),
  };
}

describe("welcome discount — account-only rule and display", () => {
  it("applies 10% to a signed-in new account at quantity 1 (not quantity-gated)", () => {
    const quote = quoteFor(1, true);
    expect(quote.order_discounts).toEqual([
      { rule_id: "welcome:first-purchase", source: "welcome", amount_cents: 390 },
    ]);
    expect(quote.grand_total_cents).toBe(3900 - 390 + 1000);
  });

  it("still applies 10% to a signed-in new account at quantity 3", () => {
    const quote = quoteFor(3, true);
    expect(quote.order_discounts).toEqual([
      { rule_id: "welcome:first-purchase", source: "welcome", amount_cents: 1170 },
    ]);
  });

  it("guest quote carries no welcome discount (eligibility is account-based)", () => {
    const quote = quoteFor(1, false);
    expect(quote.order_discounts).toEqual([]);
    expect(quote.grand_total_cents).toBe(3900 + 1000);
  });

  it("summary shows the welcome row and a total that subtracts it", () => {
    const quote = quoteFor(1, true);
    render(createElement(CommerceQuoteSummary, { quote }));
    expect(screen.getByText(BENEFIT_LABEL_KEYS.welcome)).toBeTruthy();
    const savingRows = [...document.querySelectorAll("dd")].filter((el) =>
      el.textContent?.startsWith("-"),
    );
    expect(savingRows).toHaveLength(1);
    expect(savingRows[0].textContent).toContain("3.90");
    expect(screen.getByTestId("commerce-grand-total").textContent).toContain("45.10");
  });

  it("guest note renders the account-only copy under its own test id", () => {
    render(createElement(GuestWelcomeDiscountNote));
    const note = screen.getByTestId("guest-welcome-discount-note");
    expect(note.textContent).toBe("commerce.welcome.accountOnly");
  });

  it("guest cart and guest checkout both render the shared note", () => {
    const cartSrc = readFileSync(resolve(__dirname, "../components/store/Cart.tsx"), "utf8");
    expect(cartSrc).toContain('import { GuestWelcomeDiscountNote } from "./GuestWelcomeDiscountNote";');
    expect(cartSrc).toContain("<GuestWelcomeDiscountNote />");
    const guestSrc = readFileSync(resolve(__dirname, "../routes/checkout.guest.tsx"), "utf8");
    expect(guestSrc).toContain(
      'import { GuestWelcomeDiscountNote } from "@/components/store/GuestWelcomeDiscountNote";',
    );
    expect(guestSrc).toContain("{!user && <GuestWelcomeDiscountNote />}");
  });
});
