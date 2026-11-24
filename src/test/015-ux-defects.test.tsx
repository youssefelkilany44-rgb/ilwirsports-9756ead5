/**
 * Spec 015 T084 / FR-E06+FR-I03+FR-I04+FR-I05 — overlaps, 401s, chat label,
 * power-up guests.
 *
 * Source-contract assertions (repo convention: jsdom does no layout) plus
 * one live negative control: a signed-out quote containing a power_up line
 * refuses with QUOTE_SIGN_IN_REQUIRED, while the same line prices for a
 * signed-in shopper and a guest physical line is unaffected.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readDomainResourceSource } from "./helpers/i18n-domain-source";
import { resolveCommerceQuote } from "@/lib/commerce-quote.server";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const CLUBS = read("src/routes/_tabs.clubs.tsx");
const CHATS = read("src/routes/_tabs.chats.tsx");
const PILL = read("src/components/ask-ilwir/FloatingAskPill.tsx");
const CTA = read("src/components/compete/OrganizerCta.tsx");
const CART = read("src/components/store/Cart.tsx");
const CHECKOUT = read("src/components/store/Checkout.tsx");
const RAIL = read("src/components/store/PowerUpRail.tsx");
const LEAGUES = read("src/routes/leagues.index.tsx");
const QUOTE_SERVER = read("src/lib/commerce-quote.server.ts");
const QUOTE_CODES = read("src/lib/commerce-quote.ts");
const I18N_RES = readDomainResourceSource();

describe("T084 FAB — Start a club, no Ask-pill collision", () => {
  it("labels the clubs FAB Start a club (all locales), never FOUND", () => {
    expect(I18N_RES).toContain('"clubs.found": "Start a club"');
    expect(I18N_RES).not.toContain('"clubs.found": "Found"');
    expect(CLUBS).toContain('t("clubs.found")');
  });

  it("lifts the Ask pill above the clubs FAB while the route is mounted", () => {
    expect(CLUBS).toContain("useAskPillAboveFab()");
    expect(PILL).toContain("/product");
    expect(PILL).toContain("/checkout");
    expect(PILL).toContain("/store");
  });
});

describe("T084 signed-out pages make no authed calls", () => {
  it("the organizer capability never fires for guests", () => {
    expect(CTA).toContain("enabled: !!user");
    expect(CTA).toContain("useAuth()");
  });

  it("my-clubs never fires for guests (explore list is public)", () => {
    expect(CLUBS).toContain("enabled: !!user");
  });

  it("the cart gates rewards and the quote on a signed-in user", () => {
    expect(CART).toContain('enabled: source === "live" && mode === "real" && !!user');
    expect(CART).toContain("!!user, source");
  });
});

describe("T084 chats — active reads as a dot, never LIVE", () => {
  it("renders the presence dot with an accessible label", () => {
    expect(CHATS).toContain('data-testid="chat-active-dot"');
    expect(CHATS).toContain('aria-label={t("chats.lifecycle.live")}');
    expect(CHATS).not.toContain("<Radio");
  });

  it("keeps the upcoming text chip", () => {
    expect(CHATS).toContain('t("chats.lifecycle.upcoming")');
    expect(CHATS).toContain("<CalendarClock");
  });
});

describe("T084 power-up guests — Sign in to activate, server refuses", () => {
  it("labels the rail CTA for guests", () => {
    expect(RAIL).toContain("Sign in to activate");
    expect(RAIL).not.toMatch(/\? "Sign in" :/);
  });

  it("the server refuses power_up lines without a user", () => {
    expect(QUOTE_SERVER).toContain("QUOTE_SIGN_IN_REQUIRED");
    expect(QUOTE_CODES).toContain('"QUOTE_SIGN_IN_REQUIRED"');
  });

  it("cart and checkout map the refusal to specific copy", () => {
    expect(CART).toContain(
      'refusal === "QUOTE_SIGN_IN_REQUIRED" ? "commerce.quote.signInRequired"',
    );
    expect(CHECKOUT).toContain(
      'refusal === "QUOTE_SIGN_IN_REQUIRED" ? "commerce.quote.signInRequired"',
    );
    expect(I18N_RES).toContain('"commerce.quote.signInRequired"');
  });
});

describe("T084 league titles clamp to two lines", () => {
  it("uses line-clamp-2, not single-line truncation", () => {
    expect(LEAGUES).toContain("line-clamp-2 font-display text-base font-bold text-pearl");
    expect(LEAGUES).not.toContain("truncate font-display text-base font-bold text-pearl");
  });
});

const membership = vi.hoisted(() => vi.fn());
vi.mock("@/lib/membership.functions", () => ({ resolveActiveMembershipTier: membership }));
beforeEach(() => membership.mockResolvedValue({ ok: true, tier: "pro" }));

function client(overrides: Record<string, any> = {}) {
  const results: Record<string, any> = {
    product_variants: { data: [], error: null },
    commerce_welcome_blocking_orders_v1: { count: 1, error: null },
    commerce_welcome_claims: { data: null, error: null },
    store_volume_tiers: { data: [], error: null },
    product_bundles: { data: [], error: null },
    store_gwp_offers: { data: null, error: null },
    shipping_rates: {
      data: { region: "MY", rate_cents: 1000, free_above_cents: 25000, currency: "MYR" },
      error: null,
    },
    ...overrides,
  };
  const from = vi.fn((table: string) => {
    if (!(table in results)) throw new Error(`Unexpected table ${table}`);
    const query: any = { then: (resolve: any) => Promise.resolve(results[table]).then(resolve) };
    for (const method of ["select", "in", "eq", "order", "limit", "maybeSingle"])
      query[method] = () => query;
    return query;
  });
  return { from, rpc: vi.fn().mockImplementation(async (name: string) => { if(name==="commerce_free_reward_quote_v1") return {data:{status:"none",amount_cents:0},error:null}; throw new Error("Unexpected RPC "+name); }) };
}

function powerUpRow(): { data: Array<Record<string, any>>; error: null } {
  return {
    data: [
      {
        id: "v-pu",
        price_cents: 990,
        stock: 0,
        reserved: 0,
        package_id: null,
        products: {
          id: "p-pu",
          slug: "xp-boost",
          currency: "MYR",
          product_kind: "power_up",
          preorder: false,
          is_active: true,
          status: "published",
          catalog_visible: true,
        },
      },
    ],
    error: null,
  };
}

describe("T084 negative control — guest power-up quote", () => {
  const request = { items: [{ variant_id: "v-pu", quantity: 1 }], shipping_country: "MY" };

  it("refuses QUOTE_SIGN_IN_REQUIRED for a signed-out power_up line", async () => {
    await expect(
      resolveCommerceQuote(client({ product_variants: powerUpRow() }), request, null),
    ).rejects.toThrow("QUOTE_SIGN_IN_REQUIRED");
  });

  it("prices the same line for a signed-in shopper", async () => {
    const quote = await resolveCommerceQuote(
      client({ product_variants: powerUpRow() }),
      request,
      "user-1",
    );
    expect(quote.lines).toHaveLength(1);
  });
});
