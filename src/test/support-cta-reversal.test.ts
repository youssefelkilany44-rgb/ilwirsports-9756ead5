/**
 * Spec 014 Wave 3 — T-014-040 / T-014-041 / T-014-042.
 *
 * FD-6: STORE SUPPORT = ILWIR SUPPORT CHAT.
 *
 * THIS IS A REVERSAL. `def04-anonymous-support-surface.test.ts` pinned the old
 * behaviour on purpose ("PDP FAQ section links to the public /contact page") and
 * that assertion is now the defect. It is rewritten in the SAME commit, per the
 * repo rule that exact-match assertions pinning a superseded contract get updated
 * deliberately rather than deleted quietly.
 *
 * What must stay true: `/contact` survives for legal, safety, partnership and
 * fallback. No second support system. One thread per user (the table enforces
 * `user_id UNIQUE`).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const PDP = readFileSync("src/components/store/ProductDetail.tsx", "utf8");
const CHAT = readFileSync("src/components/support/SupportChat.tsx", "utf8");
const CONTACT_ROUTE = readFileSync("src/routes/contact.tsx", "utf8");

describe("T-014-040: PDP support CTA is chat-first", () => {
  it("the PDP support affordance no longer dumps shoppers on /contact", () => {
    // The exact old defect: a plain anchor straight to the email-only page.
    expect(PDP).not.toContain('href="/contact"');
  });

  it("the CTA routes into support chat", () => {
    expect(PDP).toMatch(/openSupport|support\.open|supportChat/);
  });

  it("the support chat entry point is mounted from the PDP", () => {
    expect(PDP).toContain("SupportChat");
  });

  it("NEGATIVE CONTROL: /contact is NOT deleted — legal, safety, partnership, fallback", () => {
    expect(CONTACT_ROUTE).toContain("mailto:");
  });

  it("NEGATIVE CONTROL: no second support system was introduced", () => {
    // Exactly one chat component may exist.
    const src = readFileSync("src/components/support/SupportChat.tsx", "utf8");
    expect(src).toContain("export function SupportChat");
    // The PDP must not define its own message-sending surface.
    expect(PDP).not.toMatch(/from\("support_messages"\)\.insert/);
  });
});

describe("T-014-041: authenticated CTA carries context, reuses one thread", () => {
  it("reuses the existing reuse-or-create RPC rather than inventing a thread", () => {
    expect(CHAT).toMatch(/open_or_reuse_support_thread|openOrReuseSupportThread/);
  });

  it("accepts product/order context for the opening message", () => {
    expect(CHAT).toMatch(/contextProductSlug|contextOrderId/);
  });

  it("the table still enforces one thread per user (UNIQUE)", () => {
    const migration = readFileSync(
      "supabase/migrations/20260519174227_b8f1e809-872a-47f7-b5ee-84fd74686655.sql",
      "utf8",
    );
    expect(migration).toMatch(/user_id uuid NOT NULL UNIQUE/);
  });
});

describe("T-014-042: guest context survives sign-in", () => {
  it("the PDP builds a return route carrying context", () => {
    // Typed navigation (safer than a hand-built href): the return route is
    // passed as `search.redirect`, which /login validates with
    // isSafeInternalPath before use.
    expect(PDP).toMatch(/to: "\/login"/);
    expect(PDP).toMatch(/redirect: returnTo/);
    expect(PDP).toMatch(/const returnTo = `\/product\/\$\{slug\}/);
  });

  it("the return route is an internal path (no open redirect)", () => {
    // /login validates with isSafeInternalPath; we must only ever hand it a
    // same-origin path, never an absolute URL.
    const src = PDP;
    expect(src).not.toMatch(/redirect=\$\{[^}]*https?:/);
  });

  it("NEGATIVE CONTROL: context is never trusted as ownership proof", () => {
    // An order id in the URL is a hint for the thread body, never an
    // entitlement. The server re-checks ownership; the client must not be the
    // authority. Assert the client does not gate on it.
    expect(CHAT).not.toMatch(/contextOrderId\s*&&\s*\(await|if\s*\(contextOrderId\)\s*\{[^}]*supabase\.from\("orders"\)/);
  });
});
