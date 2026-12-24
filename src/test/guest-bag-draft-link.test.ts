/**
 * Guest bag → checkout link — regression for the 24 Dec 2026 live check where
 * /cart's "Continue to checkout" dropped the kit configuration and the guest
 * checkout refused the line ("This kit requires custom printing options").
 */
import { describe, expect, it, beforeEach } from "vitest";
import { clearGuestBag, guestCheckoutHref, readGuestBag, writeGuestBag } from "@/lib/guest-bag";

beforeEach(() => {
  clearGuestBag();
});

describe("guest checkout link carries the kit draft", () => {
  it("includes the draft id when the line was configured", () => {
    const href = guestCheckoutHref({
      variantId: "11111111-1111-4111-8111-111111111111",
      slug: "ilwir-obsidian-energy",
      qty: 1,
      draftId: "22222222-2222-4222-8222-222222222222",
      addedAt: "2026-12-24T00:00:00.000Z",
    });
    expect(href).toContain("draft=22222222-2222-4222-8222-222222222222");
    expect(href).toContain("variant=11111111-1111-4111-8111-111111111111");
    expect(href).toContain("slug=ilwir-obsidian-energy");
  });

  it("omits the draft param when the line has no configuration", () => {
    const href = guestCheckoutHref({
      variantId: "11111111-1111-4111-8111-111111111111",
      slug: "5-in-1-football-set",
      qty: 2,
      draftId: null,
      addedAt: "2026-12-24T00:00:00.000Z",
    });
    expect(href).not.toContain("draft=");
    expect(href).toContain("qty=2");
  });

  it("keeps the draft id in the bag snapshot across a reload", () => {
    writeGuestBag({
      variantId: "11111111-1111-4111-8111-111111111111",
      slug: "ilwir-obsidian-energy",
      qty: 1,
      draftId: "22222222-2222-4222-8222-222222222222",
    });
    expect(readGuestBag()?.draftId).toBe("22222222-2222-4222-8222-222222222222");
  });
});
