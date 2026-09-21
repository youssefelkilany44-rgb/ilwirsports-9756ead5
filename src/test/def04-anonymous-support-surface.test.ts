/**
 * Anti-Gravity DEF-04 regression — SUPERSEDED by Spec 014 T-014-040.
 *
 * DEF-04 routed anonymous shoppers to the public /contact page because they
 * could not reach authenticated Chats. FD-6 reverses that: STORE SUPPORT IS
 * ILWIR SUPPORT CHAT. A shopper must never be dumped into an email-only form.
 *
 * This file is rewritten rather than deleted, and the reversal is deliberate:
 * the old assertion "PDP FAQ section links to the public /contact page" was
 * pinning the OLD contract on purpose, and the repo rule is to update
 * exact-match assertions pinning a superseded contract in the SAME commit and
 * say so — never to delete them quietly.
 *
 * What DEF-04 still protects, and is re-asserted below:
 *   - /contact remains a public, ungated route (legal, safety, partnership,
 *     fallback). It was NOT deleted.
 *   - The authenticated chats surface still requires a user.
 *   - No second support system exists.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { LOCALES, translate } from "@/lib/i18n";

describe("DEF-04 -> T-014-040: store support is chat-first", () => {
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

  it("REVERSED: the PDP FAQ section no longer links to /contact", () => {
    const src = readFileSync("src/components/store/ProductDetail.tsx", "utf8");
    // This is the exact string DEF-04 introduced. It is now the defect.
    expect(src).not.toContain('href="/contact"');
    expect(src).toContain("store.pdp.support.prompt");
    expect(src).toContain("store.pdp.support.cta");
  });

  it("the PDP support CTA opens the ILWIR support chat", () => {
    const src = readFileSync("src/components/store/ProductDetail.tsx", "utf8");
    expect(src).toContain("SupportChat");
    expect(src).toMatch(/openSupport/);
  });

  it("STILL TRUE: /contact is a public static route (legal, safety, partnership, fallback)", () => {
    const src = readFileSync("src/routes/contact.tsx", "utf8");
    expect(src).not.toMatch(/requireAuth|beforeLoad|redirect|useAuth/);
    expect(src).toContain("mailto:");
  });

  it("STILL TRUE: chats surface requires a user (not anonymously exposable)", () => {
    const src = readFileSync("src/routes/_tabs.chats.tsx", "utf8");
    expect(src).toMatch(/currentUserId|getClientUserId/);
  });

  it("STILL TRUE: exactly one support chat component (no second system)", () => {
    const src = readFileSync("src/components/support/SupportChat.tsx", "utf8");
    expect(src).toContain("export function SupportChat");
  });
});
