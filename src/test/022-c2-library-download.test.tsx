/**
 * 022 / C2-03 — /library renders as a normal page and every download starts from
 * a user tap, in the same tab, without an iframe or a window.open.
 *
 * Owner screenshot 2026-10-24: the Lovable preview of /library showed "This page
 * has been blocked by Microsoft Edge". The page navigated its own tab (inside the
 * preview frame) to the raw signed storage URL, which served the PDF inline. The
 * fix: the signed link is an attachment (digital-delivery.server.ts), and the tap
 * hands it to the browser through a transient <a> in the same tab. A failed tap
 * stays on the page with a plain message and a retry.
 *
 * Evidence class: LOCAL_TESTED. The Edge rendering itself is UNVERIFIED here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: any) => ({ ...opts, options: opts }),
  Link: ({ children, to, ...props }: any) => React.createElement("a", { href: to, ...props }, children),
}));
vi.mock("@/lib/store/library.functions", () => ({
  listMyLibrary: "list",
  getLibraryDownloadUrl: "download",
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (name: string) => (input: unknown) =>
    name === "download" ? getLibraryDownloadUrlMock(input) : Promise.resolve({ items: [] }),
}));
vi.mock("@/lib/query-client", () => ({ withAuthFallback: (fn: any) => fn }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: actor }, authConfirmed: true }) }));
vi.mock("@/components/AuthLapseEmpty", () => ({ AuthLapseEmpty: () => React.createElement("div", null, "Sign in") }));
vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => React.createElement("button", { type: "button" }, "Back"),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const getLibraryDownloadUrlMock = vi.fn();
let actor = "u-1";
let mockQuery: { data: unknown; isLoading: boolean; isError: boolean; refetch: () => void } = {
  data: { viewerId: "u-1", items: [] },
  isLoading: false,
  isError: false,
  refetch: () => undefined,
};
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => mockQuery,
}));

import { LibraryPage } from "@/routes/library";
import { LocaleStoreProvider } from "@/lib/i18n";
import { isSignedDownloadUrl, startSignedDownload } from "@/lib/store/library-download";

const SIGNED = "https://proj.supabase.co/storage/v1/object/sign/digital/dua-card.pdf?token=abc";
const TICKET = "https://library.fixture.test/api/store/ticket/11111111-2222-4333-8444-555555555555";
const ITEM = {
  entitlementId: "11111111-2222-4333-8444-555555555555",
  product: { title: "[QA] Free Dua Card (PDF)" },
  version: 1,
  downloadsLeft: 3,
};

function renderPage() {
  return render(
    <LocaleStoreProvider initial="en"><LibraryPage /></LocaleStoreProvider>,
  );
}

beforeEach(() => {
  actor="u-1";
  vi.stubGlobal("location", new URL("https://library.fixture.test/library"));
  getLibraryDownloadUrlMock.mockReset();
  mockQuery = { data: { viewerId: "u-1", items: [ITEM] }, isLoading: false, isError: false, refetch: () => undefined };
});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});

describe("C2-03: the signed link is opened as a download, never in a frame or a new window", () => {
  it("the page renders its list with no iframe", () => {
    const { container } = renderPage();
    expect(screen.getByTestId("library-list")).toBeTruthy();
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("a tap hands the signed link to the browser through a same-tab link, with no window.open", async () => {
    getLibraryDownloadUrlMock.mockResolvedValue({ ok: true, viewerId: "u-1", url: TICKET, expiresIn: 60 });
    const clicked: Array<{ href: string; target: string }> = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ href: this.href, target: this.target });
      });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderPage();
    fireEvent.click(screen.getByTestId("library-download"));
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]).toEqual({ href: TICKET, target: "_self" });
    expect(openSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
    openSpy.mockRestore();
  });

  it("a link that is not https is never opened, and the page says so with a retry", async () => {
    getLibraryDownloadUrlMock.mockResolvedValue({ ok: true, viewerId: "u-1", url: "javascript:alert(1)", expiresIn: 600 });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    renderPage();
    fireEvent.click(screen.getByTestId("library-download"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/couldn.t open|could not open|try again/i);
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it.each(["https://ilwirsports.app/api/store/ticket/11111111-2222-4333-8444-555555555555", SIGNED, TICKET + "?token=untrusted"])("rejects an unbound ticket %s", async (url) => {
    getLibraryDownloadUrlMock.mockResolvedValue({ok:true,viewerId:"u-1",url,expiresIn:60});
    const clickSpy=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>undefined);
    renderPage();fireEvent.click(screen.getByTestId("library-download"));
    expect(await screen.findByRole("alert")).toBeTruthy();expect(clickSpy).not.toHaveBeenCalled();clickSpy.mockRestore();
  });
  it("never shows another account cache or opens its late ticket after actor switch",async()=>{
    let resolve!: (v:unknown)=>void;
    getLibraryDownloadUrlMock.mockReturnValue(new Promise(r=>{resolve=r;}));
    const click=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>undefined);
    const view=renderPage();fireEvent.click(screen.getByTestId("library-download"));
    actor="u-2";view.rerender(<LocaleStoreProvider initial="en"><LibraryPage /></LocaleStoreProvider>);
    expect(screen.queryByTestId("library-download")).toBeNull();
    resolve({ok:true,viewerId:"u-1",url:TICKET,expiresIn:60});
    await new Promise(r=>setTimeout(r,0));expect(click).not.toHaveBeenCalled();click.mockRestore();
  });
  it("a refused tap shows a human-readable message and a retry that asks the server again", async () => {
    getLibraryDownloadUrlMock.mockResolvedValue({ ok: false, reason: "revoked" });
    renderPage();
    fireEvent.click(screen.getByTestId("library-download"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/try again/i);
    getLibraryDownloadUrlMock.mockResolvedValue({ ok: true, viewerId: "u-1", url: TICKET, expiresIn: 60 });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    await waitFor(() => expect(getLibraryDownloadUrlMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(clickSpy).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    clickSpy.mockRestore();
  });

  it("an exhausted download limit is not offered as a retryable failure", async () => {
    getLibraryDownloadUrlMock.mockResolvedValue({ ok: false, reason: "limit_reached" });
    renderPage();
    fireEvent.click(screen.getByTestId("library-download"));
    await waitFor(() => expect(getLibraryDownloadUrlMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("the error and empty states stay human-readable, with their retry or store link", () => {
    mockQuery = { data: undefined, isLoading: false, isError: true, refetch: () => undefined };
    const { unmount } = renderPage();
    expect(screen.getByTestId("library-failed")).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
    unmount();
    mockQuery = { data: { viewerId: "u-1", items: [] }, isLoading: false, isError: false, refetch: () => undefined };
    renderPage();
    expect(screen.getByTestId("library-empty")).toBeTruthy();
    expect(screen.getByRole("link", { name: /store|browse/i })).toBeTruthy();
  });
});

describe("C2-03: startSignedDownload only ever hands over an https link, in the same tab", () => {
  it("accepts https and refuses every other scheme", () => {
    expect(isSignedDownloadUrl(SIGNED)).toBe(true);
    expect(isSignedDownloadUrl("http://proj.supabase.co/x")).toBe(false);
    expect(isSignedDownloadUrl("javascript:alert(1)")).toBe(false);
    expect(isSignedDownloadUrl("data:application/pdf;base64,AAAA")).toBe(false);
    expect(isSignedDownloadUrl("")).toBe(false);
    expect(isSignedDownloadUrl(null)).toBe(false);
  });

  it("clicks a transient anchor in the same document and removes it", () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    expect(startSignedDownload(SIGNED)).toBe(true);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(document.querySelectorAll("a[href^='https://proj.supabase.co/storage']")).toHaveLength(0);
    clickSpy.mockRestore();
  });

  it("returns false and clicks nothing for a refused scheme", () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    expect(startSignedDownload("javascript:alert(1)")).toBe(false);
    expect(clickSpy).not.toHaveBeenCalled();
    clickSpy.mockRestore();
  });
});
