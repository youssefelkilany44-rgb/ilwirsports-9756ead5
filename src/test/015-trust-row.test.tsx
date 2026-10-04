/**
 * Spec 015 T082 / FR-E01 — delivery & returns truth.
 *
 * - TrustRow renders explicit settings text when provided.
 * - TrustRow renders the honest fallback (never blank, never invented)
 *   when nothing is set.
 * - /shipping-returns carries SEO meta + canonical and the same fallback.
 * - The sitemap lists /shipping-returns; the admin settings page edits the
 *   truth; the PDP and cart both mount the row.
 */
import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mocks = vi.hoisted(() => ({
  trustSettings: { delivery_window_text: null, returns_policy_text: null } as any,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  createFileRoute: () => () => ({}),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => () => Promise.resolve(mocks.trustSettings),
  createServerFn: () => {
    const chain: any = {
      middleware: () => chain,
      inputValidator: () => chain,
      validator: () => chain,
      handler: () => vi.fn(),
    };
    return chain;
  },
}));

vi.mock("@/lib/store-trust.functions", () => ({
  getStoreTrustSettings: (...args: unknown[]) =>
    Promise.resolve(mocks.trustSettings),
  setStoreTrustSettings: vi.fn(),
}));

import { TrustRow } from "@/components/store/TrustRow";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function renderRow(props?: {
  deliveryText?: string | null;
  returnsText?: string | null;
}) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <TrustRow variant="pdp" {...props} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.trustSettings = { delivery_window_text: null, returns_policy_text: null };
});

afterEach(() => {
  cleanup();
});

describe("T082 TrustRow — explicit text wins", () => {
  it("renders the admin-set delivery and returns lines", () => {
    renderRow({
      deliveryText: "Ships from KL in 2–5 working days",
      returnsText: "14-day returns for damaged items",
    });
    expect(screen.getByText(/Ships from KL/)).toBeDefined();
    expect(screen.getByText(/14-day returns/)).toBeDefined();
    expect(screen.getByText(/Shipping & returns/)).toBeDefined();
  });
});

describe("T082 TrustRow — honest fallback when unset", () => {
  it("renders the fallback copy and the details link, never a blank row", () => {
    const { container } = renderRow();
    const text = container.textContent ?? "";
    expect(text).toMatch(/Delivery:/);
    expect(text).toMatch(/Returns:/);
    expect(text).toMatch(/checkout shows the exact window/i);
    expect(text).toMatch(/within 14 days/i);
    expect(screen.getByText(/Shipping & returns/)).toBeDefined();
  });

  it("reads the live settings locale map when props are absent", async () => {
    mocks.trustSettings = {
      delivery_window_text: { en: "Live delivery line" },
      returns_policy_text: { en: "Live returns line" },
    };
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <TrustRow variant="cart" />
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Live delivery line/)).toBeDefined();
    expect(await screen.findByText(/Live returns line/)).toBeDefined();
  });
});

describe("T082 wiring — page, sitemap, admin, surfaces", () => {
  const PAGE = read("src/routes/shipping-returns.tsx");
  const SITEMAP = read("src/lib/sitemap-shared.ts");
  const ADMIN = read("src/routes/admin.store.settings.tsx");
  const PDP = read("src/components/store/ProductDetail.tsx");
  const CART = read("src/components/store/Cart.tsx");
  const TREE = read("src/routeTree.gen.ts");
  const I18N = read("src/lib/i18n.tsx");

  it("the page carries SEO meta + canonical and the fallback", () => {
    expect(PAGE).toContain("Shipping & Returns — ILWIR SPORTS");
    expect(PAGE).toContain("canonical");
    expect(PAGE).toContain("store.trust.deliveryFallback");
    expect(PAGE).toContain("store.trust.returnsFallback");
  });

  it("the sitemap lists /shipping-returns and the route tree registers it", () => {
    expect(SITEMAP).toContain("/shipping-returns");
    expect(TREE).toContain("/shipping-returns");
    expect(TREE).toContain("ShippingReturnsRoute");
  });

  it("the admin settings page edits the truth", () => {
    expect(ADMIN).toContain("TrustSettingsPanel");
    expect(ADMIN).toContain("delivery_window_text");
    expect(ADMIN).toContain("returns_policy_text");
  });

  it("the PDP and the cart both mount the row", () => {
    expect(PDP).toContain('<TrustRow variant="pdp"');
    expect(CART).toContain('<TrustRow variant="cart"');
  });

  it("the fallback keys exist in i18n", () => {
    expect(I18N).toContain("store.trust.deliveryFallback");
    expect(I18N).toContain("store.trust.returnsFallback");
    expect(I18N).toContain("store.trust.detailsLink");
  });
});
