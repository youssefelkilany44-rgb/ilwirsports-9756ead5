/**
 * Anti-Gravity DEF-04 regression: anonymous buyers must reach support without
 * touching authenticated Chats. The PDP FAQ carries a public /contact link;
 * /contact itself is a static public route (no auth gate).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { LOCALES, translate } from "@/lib/i18n";

describe("DEF-04: anonymous pre-purchase support surface", () => {
  it("PDP support prompt + CTA translate in every locale (no raw keys leak)", () => {
    for (const locale of LOCALES) {
      for (const key of ["store.pdp.support.prompt", "store.pdp.support.cta"]) {
        const s = translate(locale, key);
        expect(s, `${locale}:${key}`).not.toBe(key);
        expect(s, `${locale}:${key}`).not.toContain("⟦");
        expect(s.length, `${locale}:${key}`).toBeGreaterThan(3);
      }
    }
  });

  it("PDP FAQ section links to the public /contact page", () => {
    const src = readFileSync("src/components/store/ProductDetail.tsx", "utf8");
    expect(src).toContain('href="/contact"');
    expect(src).toContain("store.pdp.support.prompt");
    expect(src).toContain("store.pdp.support.cta");
  });

  it("/contact is a public static route (no auth gate, no chat surface)", () => {
    const src = readFileSync("src/routes/contact.tsx", "utf8");
    expect(src).not.toMatch(/requireAuth|beforeLoad|redirect|useAuth/);
    expect(src).toContain("mailto:");
  });

  it("NEGATIVE CONTROL: chats surface still requires a user (not anonymously exposable)", () => {
    const src = readFileSync("src/routes/_tabs.chats.tsx", "utf8");
    expect(src).toMatch(/currentUserId|getClientUserId/);
  });
});
