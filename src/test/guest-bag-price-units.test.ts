/**
 * Guest bag price units — regression for the 23 Dec 2026 live check where the
 * store bag showed ILWIR Obsidian Energy at RM 0.35 instead of RM 35.00.
 *
 * The add-to-cart flow carries `price` in ringgit (the same number analytics
 * sends as `value`); the browser-stored guest bag snapshot keeps integer cents.
 */
import { describe, expect, it, beforeEach } from "vitest";
import {
  clearGuestBag,
  guestBagPriceCents,
  readGuestBag,
  writeGuestBag,
} from "@/lib/guest-bag";

beforeEach(() => {
  clearGuestBag();
});

describe("guest bag price units", () => {
  it("converts the ringgit price from the add flow into cents", () => {
    expect(guestBagPriceCents(35)).toBe(3500);
    expect(guestBagPriceCents(12.5)).toBe(1250);
    expect(guestBagPriceCents(0)).toBe(0);
  });

  it("leaves the snapshot empty when no usable price is known", () => {
    expect(guestBagPriceCents(undefined)).toBeNull();
    expect(guestBagPriceCents(null)).toBeNull();
    expect(guestBagPriceCents(Number.NaN)).toBeNull();
    expect(guestBagPriceCents(-1)).toBeNull();
  });

  it("a stored RM 35.00 line displays as RM 35.00, never RM 0.35", () => {
    writeGuestBag({
      variantId: "11111111-1111-4111-8111-111111111111",
      slug: "ilwir-obsidian-energy",
      qty: 1,
      title: "ILWIR Obsidian Energy",
      priceCents: guestBagPriceCents(35),
      currency: "MYR",
    });
    const line = readGuestBag();
    expect(line?.priceCents).toBe(3500);
    const shown = (line!.priceCents! * line!.qty) / 100;
    expect(shown).toBe(35);
    expect(
      new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(shown),
    ).toContain("35.00");
  });
});
