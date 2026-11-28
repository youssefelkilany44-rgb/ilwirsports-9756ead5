/**
 * Spec 015 T085 / FR-I06 — state completeness, store area.
 *
 * Every 015-touched store surface renders loading / empty / restricted /
 * failed / success. Lightweight surfaces render for real (mocked server
 * fns); the PDP/cart rows are pinned by their own suites (see below).
 */
import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("@/components/store/FreeRewardReceiptCard",()=>({FreeRewardReceiptCard:()=>null}));
vi.mock("@/hooks/use-customer-commerce-realtime",()=>({useCustomerCommerceRealtime:()=>undefined}));

const mocks = vi.hoisted(() => ({
  libraryResult: null as unknown,
  libraryError: null as unknown,
  lapsed: false,
  signedOut: false,
  trustSettings: { delivery_window_text: null, returns_policy_text: null } as any,
  trustError: null as unknown,
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
  useNavigate: () => vi.fn(),
  useRouter: () => ({}),
  useLocation: () => ({ pathname: "/library" }),
  createFileRoute: () => (options: any) => ({ ...options, useLoaderData: () => mocks.trustError ? {delivery_window_text:null,returns_policy_text:null} : mocks.trustSettings }),
}));

vi.mock("@tanstack/react-start", () => ({
  // Pass-through: the @/lib mocks below already ARE query functions with
  // controllable results, so useServerFn just returns what it was given.
  useServerFn: (fn: unknown) => (typeof fn === "function" ? fn : () => Promise.resolve({})),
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

vi.mock("@/lib/store/library.functions", () => ({
  listMyLibrary: () => {
    if (mocks.libraryError) return Promise.reject(mocks.libraryError);
    return Promise.resolve(mocks.libraryResult);
  },
  // Phase C (C3): the download button calls this auth-middleware server fn.
  getLibraryDownloadUrl: () => Promise.resolve({ ok: true, url: "https://signed.example/f", expiresIn: 600 }),
}));

vi.mock("@/lib/store-trust.functions", () => ({
  getStoreTrustSettings: () => {
    if (mocks.trustError) return Promise.reject(mocks.trustError);
    return Promise.resolve(mocks.trustSettings);
  },
  setStoreTrustSettings: vi.fn(),
}));

vi.mock("@/lib/auth-lapse", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useIsAuthLapsed: () => mocks.lapsed };
});

// F-004 (2026-10-05): the library only reads for a confirmed signed-in user.
vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useAuth: () => ({ user: mocks.signedOut ? null : { id: "u-1" }, authConfirmed: true, actorRevision: 1 }) };
});

vi.mock("@/lib/auth-boot", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, authBoot: { getState: () => ({
    authConfirmed: true, actorRevision: 1,
    user: mocks.signedOut ? null : {id:"u-1"},
    session: mocks.signedOut ? null : {user:{id:"u-1"},access_token:"fixture-token"},
  }) } };
});
import { LocaleStoreProvider } from "@/lib/i18n";
import { LibraryPage } from "@/routes/library";
import { ShippingReturnsPage } from "@/routes/shipping-returns";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

// useI18n needs the request-owned locale provider (021 T011/T012), so every render supplies it.
function renderWithClient(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={client()}>
      <LocaleStoreProvider initial="en">{ui}</LocaleStoreProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.libraryResult = null;
  mocks.libraryError = null;
  mocks.lapsed = false;
  mocks.signedOut = false;
  mocks.trustSettings = { delivery_window_text: null, returns_policy_text: null };
  mocks.trustError = null;
});

afterEach(() => cleanup());

describe("T085 library — all five states", () => {
  it("loading renders skeletons, not content", () => {
    mocks.libraryResult = new Promise(() => {});
    const { container } = renderWithClient(<LibraryPage />);
    expect(container.querySelector('[data-testid="library-loading"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="library-list"]')).toBeNull();
  });

  it("failed renders the error with a retry", async () => {
    mocks.libraryError = new Error("down");
    renderWithClient(<LibraryPage />);
    expect(await screen.findByTestId("library-failed", undefined, {timeout:3000})).toBeDefined();
  });

  it("empty invites the shopper back to the store", async () => {
    mocks.libraryResult = { viewerId: "u-1", items: [] };
    renderWithClient(<LibraryPage />);
    expect(await screen.findByTestId("library-empty")).toBeDefined();
  });

  it("success lists entitlements with 44px download targets", async () => {
    mocks.libraryResult = {
      viewerId: "u-1", items: [{ entitlementId: "e1", product: { title: "Guide" }, version: 2, downloadsLeft: 3 }],
    };
    const { container } = renderWithClient(<LibraryPage />);
    expect(await screen.findByTestId("library-list")).toBeDefined();
    // Phase C (C3): a button (bearer-authenticated server fn), not a bare link.
    expect(container.querySelector('a[href="/api/store/download/e1"]')).toBeNull();
    const btn = container.querySelector('[data-testid="library-download"]');
    expect(btn?.tagName).toBe("BUTTON");
    expect(btn?.className).toContain("min-h-[44px]");
  });

  it("R121 welcomes a clean guest without claiming their session expired", () => {
    mocks.signedOut = true;
    renderWithClient(<LibraryPage />);
    expect(screen.getByTestId("library-restricted")).toBeDefined();
    expect(screen.getByText("Sign in to access your library")).toBeDefined();
    expect(screen.queryByText(/your session expired/i)).toBeNull();
  });
  it("restricted (auth lapsed) explains instead of failing", () => {
    mocks.lapsed = true;
    renderWithClient(<LibraryPage />);
    expect(screen.getByTestId("library-restricted")).toBeDefined();
  });
});

describe("T085 shipping-returns — loading / failed-fallback / success", () => {
  it("SSR fallback is immediately readable while the network is unresolved", () => {
    mocks.trustSettings = new Promise(() => {});
    renderWithClient(<ShippingReturnsPage />);
    expect(screen.getByText(/checkout shows the exact window/i)).toBeDefined();
  });

  it("a settings failure still renders the honest fallback (never blank)", async () => {
    mocks.trustError = new Error("down");
    const { container } = renderWithClient(<ShippingReturnsPage />);
    expect(await screen.findByText(/checkout shows the exact window/i)).toBeDefined();
    expect(container.textContent).toMatch(/within 14 days/i);
  });

  it("set text wins over the fallback", async () => {
    mocks.trustSettings = {
      delivery_window_text: { en: "Ships in 48 hours" },
      returns_policy_text: { en: "30-day returns" },
    };
    renderWithClient(<ShippingReturnsPage />);
    expect(await screen.findByText("Ships in 48 hours")).toBeDefined();
    expect(await screen.findByText("30-day returns")).toBeDefined();
  });
});

describe("T085 PDP/cart rows — pinned by their own suites", () => {
  it("the PDP mounts the trust row, the sticky meta and the compact budget", () => {
    const pdp = read("src/components/store/ProductDetail.tsx");
    expect(pdp).toContain('<TrustRow variant="pdp"');
    expect(pdp).toContain('data-testid="pdp-sticky-meta"');
    expect(pdp).toContain('data-testid="pdp-sticky-title"');
  });

  it("the cart mounts its trust row below the trust chips", () => {
    const cart = read("src/components/store/Cart.tsx");
    expect(cart).toContain('<TrustRow variant="cart"');
  });
});
