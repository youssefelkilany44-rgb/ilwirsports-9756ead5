vi.mock("@/hooks/use-customer-commerce-realtime", () => ({ useCustomerCommerceRealtime: () => undefined }));
vi.mock("@/components/store/FreeRewardReceiptCard",()=>({FreeRewardReceiptCard:()=>null}));
vi.mock("@/components/store/LibraryPdfReader",()=>({LibraryPdfReader:({title,onClose}:any)=><div role="dialog">{title}<button onClick={onClose}>Close reader</button></div>}));
/**
 * Spec 015 T023 / FR-C04 — "My library" page, receipt link, admin resend/revoke.
 *
 * - i18n: the 7 library keys exist and are non-empty in all 7 locales
 *   (the coverage gate fails the suite otherwise).
 * - Library page states (listMyLibrary mocked at the module boundary):
 *   loading / failed + retry / empty + store link / items with a 44 px
 *   download button and an exhausted-limit label.
 * - Receipt template renders the library section only when the order has
 *   digital lines; both send sites pass the flag (source-pinned).
 * - Admin: three staff-guarded functions (list / revoke / resend) and the
 *   order-detail section (source-pinned, no live mail in tests).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { LOCALES, LocaleStoreProvider, translate } from "@/lib/i18n";
import OrderReceipt from "@/lib/email-templates/order-receipt";

vi.mock("@/lib/store/library.functions", () => ({
  listMyLibrary: vi.fn(),
  // Phase C (C3): the button calls an auth-middleware server fn, not a bare link.
  getLibraryDownloadUrl: vi.fn(async () => ({ ok: true, url: "https://signed.example/f", expiresIn: 600 })),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return { ...actual, useQuery: vi.fn() };
});
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => opts,
  Link: ({ children, to, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
// F-004 (2026-10-05): the library only reads for a confirmed signed-in user.
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "u-1" }, authConfirmed: true, actorRevision: 1 }),
}));
vi.mock("@/lib/query-client", () => ({
  // T085: the page uses the nullable object form (listMyLibrary resolves
  // { items }, which the array helper would coerce to []).
  withAuthFallback: (fn: any) => fn,
  withAuthFallbackArray: (fn: any) => fn,
}));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => <button type="button">Back</button>,
}));

import { useQuery } from "@tanstack/react-query";
import { listMyLibrary, getLibraryDownloadUrl } from "@/lib/store/library.functions";
import { LibraryPage } from "@/routes/library";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const mockedQuery = vi.mocked(useQuery);

const LIBRARY_KEYS = [
  "library.title",
  "library.empty",
  "library.browseStore",
  "library.download",
  "library.limitReached",
  "library.failed",
  "library.retry",
];

function queryState(state: Record<string, unknown>) {
  mockedQuery.mockReturnValue({ refetch: vi.fn(), ...state } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("T023 library i18n — 7 keys × 7 locales", () => {
  it("has every key non-empty in every locale", () => {
    expect(LOCALES).toHaveLength(7);
    for (const locale of LOCALES) {
      for (const key of LIBRARY_KEYS) {
        const copy = translate(locale, key);
        expect(copy, `${locale}:${key}`).toBeTruthy();
        expect(copy, `${locale}:${key}`).not.toBe(key);
      }
    }
  });
});

describe("T023 library page states", () => {
  it("renders loading skeletons", () => {
    queryState({ data: undefined, isLoading: true, isError: false });
    render(<LocaleStoreProvider initial="en"><LibraryPage /></LocaleStoreProvider>);
    expect(screen.getByTestId("library-loading")).toBeDefined();
    expect(mockedQuery).toHaveBeenLastCalledWith(expect.objectContaining({queryKey:["my-library","u-1",1],enabled:true}));
  });

  it("renders the failed state with a retry that refetches", () => {
    const refetch = vi.fn();
    mockedQuery.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch } as never);
    render(<LocaleStoreProvider initial="en"><LibraryPage /></LocaleStoreProvider>);
    expect(screen.getByTestId("library-failed")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("renders the empty state with a store link", () => {
    queryState({ data: { viewerId: "u-1", items: [] }, isLoading: false, isError: false });
    render(<LocaleStoreProvider initial="en"><LibraryPage /></LocaleStoreProvider>);
    expect(screen.getByTestId("library-empty")).toBeDefined();
    const browse = screen.getByRole("link", { name: /browse the store/i });
    expect(browse.getAttribute("href")).toBe("/store");
  });

  it("renders items with a 44 px download button and an exhausted label", () => {
    queryState({
      data: {
        viewerId: "u-1", items: [
          {
            entitlementId: "e-1",
            product: { id: "p-1", title: "Guide PDF", slug: "guide", product_kind: "digital_download", download_limit: 3 },
            version: 2,
            downloadsLeft: 2,
            created_at: "2026-10-03T00:00:00Z",
          },
          {
            entitlementId: "e-2",
            product: { id: "p-2", title: "Old pack", slug: "pack", product_kind: "digital_download", download_limit: 1 },
            version: 1,
            downloadsLeft: 0,
            created_at: "2026-10-02T00:00:00Z",
          },
        ],
      },
      isLoading: false,
      isError: false,
    });
    render(<LocaleStoreProvider initial="en"><LibraryPage /></LocaleStoreProvider>);
    expect(screen.getByTestId("library-list")).toBeDefined();
    // Phase C (C3): a bare <a href> sent no bearer token (session is in
    // localStorage) so signed-in downloads were 401. It is now a button that
    // calls the auth-middleware server fn and opens the returned signed URL.
    expect(screen.queryByRole("link", { name: /^download$/i })).toBeNull();
    const dl = screen.getByTestId("library-download");
    expect(dl.tagName).toBe("BUTTON");
    expect(dl.className).toContain("min-h-[44px]");
    expect(getLibraryDownloadUrl).toBeDefined();
    expect(screen.getByText(/download limit reached/i)).toBeDefined();
    expect(listMyLibrary).toBeDefined();
  });
});

describe("T023 receipt library section", () => {
  it("links the library only when the order has digital lines", () => {
    const withDigital = render(
      <OrderReceipt orderId="11111111-1111-4111-8111-111111111111" hasDigitalItems />,
    );
    expect(withDigital.getByText(/open my library/i).getAttribute("href")).toContain("/library");
    withDigital.unmount();
    const physical = render(<OrderReceipt orderId="11111111-1111-4111-8111-111111111111" />);
    expect(physical.queryByText(/open my library/i)).toBeNull();
    physical.unmount();
  });

  it("passes the flag from both guest and member receipt sends", () => {
    const senders = read("src/lib/guest-account.server.ts");
    // The invariant is "EVERY order-receipt sender passes hasDigitalItems", not a
    // sender COUNT: a count of 2 went stale the moment Phase E Task 3 added the
    // legitimate third sender `sendFreeClaimReceipt`. Slice the file at each
    // mailer call and require the flag inside every order-receipt call, so a
    // fourth sender that forgets it fails here instead of slipping through.
    const CALL = "sendTransactionalEmailServer({";
    const calls = senders
      .split(CALL)
      .slice(1)
      .filter((body) => /^\s*templateName: "order-receipt"/.test(body));
    // Floor guard: guest + member + free-claim. Stops a vacuous pass if the
    // call shape changes and the split matches nothing.
    expect(calls.length).toBeGreaterThanOrEqual(3);
    for (const body of calls) {
      expect(body).toMatch(/hasDigitalItems: await orderHasDigitalItems\(args\.orderId\)/);
    }
    // Phase C (C6): order_items has no product_id — reach the product via the variant.
    expect(senders).not.toContain("products:product_id(product_kind)");
    expect(senders).toContain("variant:variant_id(products(product_kind))");
    // Phase C (C4): linking a guest order also links its unowned entitlements.
    const linkBlock = senders.slice(senders.indexOf('.from("product_entitlements")'));
    expect(linkBlock.length).toBeGreaterThan(0);
    expect(linkBlock).toContain(".update({ user_id: userId })");
    expect(linkBlock).toContain('.is("user_id", null)');
  });
});

describe("T023 admin resend/revoke + orders link shape", () => {
  const ADMIN = read("src/lib/admin.functions.ts");

  function bodyOf(source: string, name: string): string {
    const start = source.indexOf(`export const ${name} = createServerFn`);
    expect(start, `missing ${name}`).toBeGreaterThanOrEqual(0);
    const next = source.indexOf("export const ", start + 10);
    return source.slice(start, next === -1 ? undefined : next);
  }

  it("exposes three staff-guarded entitlement functions", () => {
    for (const name of ["listOrderEntitlementsAdmin", "revokeOrderEntitlementAdmin", "resendOrderReceiptAdmin"]) {
      expect(bodyOf(ADMIN, name)).toContain('assertStaff(supabase, userId, ["admin", "store_manager"])');
    }
  });

  it("revokes by status flip (never delete) and resends under a fresh key, audited", () => {
    const revoke = bodyOf(ADMIN, "revokeOrderEntitlementAdmin");
    expect(revoke).toContain('status: "revoked"');
    expect(revoke).toContain("store.entitlement_revoke");
    expect(revoke).not.toContain(".delete(");
    const resend = bodyOf(ADMIN, "resendOrderReceiptAdmin");
    expect(resend).toContain("order-receipt:admin-resend:");
    expect(resend).toContain("store.receipt_resend");
    expect(resend).toContain('templateName: "order-receipt"');
  });

  it("Phase E Task 3b: resend renders token-receipt copy for a free guest order (no account)", () => {
    const resend = bodyOf(ADMIN, "resendOrderReceiptAdmin");
    expect(resend).toContain("payment_mode");
    expect(resend).toContain("accountCreated");
    // Free + guest => false; every other combination => true.
    expect(resend).toMatch(/payment_mode\s*===\s*"free"\s*&&\s*!o\.user_id/);
  });

  it("shows the section on the order detail page with confirm-gated actions", () => {
    const detail = read("src/routes/admin.orders.$id.tsx");
    expect(detail).toContain("DigitalDownloadsSection");
    expect(detail).toContain("Resend receipt");
    expect(detail).toContain("Revoke");
    expect(detail).toContain("window.confirm");
  });

  it("links the library from the bottom of the orders page", () => {
    const orders = read("src/routes/orders.tsx");
    expect(orders).toContain('to="/library"');
    // Stale pin moved (022 C2-03): the label is the orders.myDownloads i18n entry,
    // whose English text is "My downloads". The behaviour check is the /library link.
    expect(orders).toContain('t("orders.myDownloads")');
  });
});

describe("R123 separate Read action",()=>{
  it("opens an owned PDF even when download allowance is exhausted, not for a ZIP",()=>{
    queryState({data:{viewerId:"u-1",items:[
      {entitlementId:"e1",product:{title:"Owned PDF"},version:1,assetReady:true,readablePdf:true,downloadsLeft:0,accessStatus:"active"},
      {entitlementId:"e2",product:{title:"ZIP pack"},version:1,assetReady:true,readablePdf:false,downloadsLeft:2,accessStatus:"active"},
    ]},isLoading:false,isError:false});
    render(<LocaleStoreProvider initial="en"><LibraryPage/></LocaleStoreProvider>);
    expect(screen.getAllByTestId("library-read")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button",{name:"Read Owned PDF"}));
    expect(screen.getByRole("dialog")).toHaveTextContent("Owned PDF");
    expect(getLibraryDownloadUrl).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Close reader"}));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
