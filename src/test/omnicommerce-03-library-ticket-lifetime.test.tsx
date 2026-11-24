import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  auth: { user: { id: "actor-a" } as { id: string } | null, authConfirmed: true, actorRevision: 1 },
  download: vi.fn(),
  deliver: vi.fn(),
  refetch: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({
    children,
    to,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { to?: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/library.functions", () => ({
  listMyLibrary: vi.fn(),
  getLibraryDownloadUrl: state.download,
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => state.auth }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { getState: () => state.auth } }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => false }));
vi.mock("@/lib/query-client", () => ({ withAuthFallback: (fn: unknown) => fn }));
vi.mock("@/lib/store/library-download", () => ({ startSignedDownload: state.deliver }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/components/AuthLapseEmpty", () => ({ AuthLapseEmpty: () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: {
      items: [
        {
          entitlementId: "11111111-2222-4333-8444-555555555555",
          product: { title: "Owned guide" },
          version: 1,
          downloadsLeft: 3,
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: state.refetch,
    isFetching: false,
  }),
}));
import { LibraryPage } from "@/routes/library";
let finish: (value: unknown) => void;
beforeEach(() => {
  state.auth = { user: { id: "actor-a" }, authConfirmed: true, actorRevision: 1 };
  state.download.mockReset();
  state.deliver.mockReset().mockReturnValue(true);
  state.refetch.mockReset();
  state.download.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function begin() {
  const view = render(<LibraryPage />);
  fireEvent.click(screen.getByTestId("library-download"));
  return view;
}
async function resolveTicket() {
  await act(async () => finish({ ok: true, url: "https://store.example/ticket", expiresIn: 60 }));
}
describe("issued library ticket delivery uses actor lifetime", () => {
  it("delivers once after same-actor SPA route unmount without updating old state", async () => {
    const view = begin();
    view.unmount();
    await resolveTicket();
    expect(state.deliver).toHaveBeenCalledExactlyOnceWith("https://store.example/ticket");
    expect(state.refetch).not.toHaveBeenCalled();
  });
  it("coalesces duplicate taps before issuance", async () => {
    begin();
    fireEvent.click(screen.getByTestId("library-download"));
    await resolveTicket();
    expect(state.download).toHaveBeenCalledTimes(1);
    expect(state.deliver).toHaveBeenCalledTimes(1);
  });
  for (const scenario of ["other-account", "A-B-A", "signed-out", "unconfirmed"]) {
    it("never delivers an old ticket after " + scenario, async () => {
      const view = begin();
      view.unmount();
      if (scenario === "other-account")
        state.auth = { user: { id: "actor-b" }, authConfirmed: true, actorRevision: 2 };
      if (scenario === "A-B-A")
        state.auth = { user: { id: "actor-a" }, authConfirmed: true, actorRevision: 3 };
      if (scenario === "signed-out")
        state.auth = { user: null, authConfirmed: true, actorRevision: 2 };
      if (scenario === "unconfirmed")
        state.auth = { user: { id: "actor-a" }, authConfirmed: false, actorRevision: 1 };
      await resolveTicket();
      expect(state.deliver).not.toHaveBeenCalled();
    });
  }
  it("checks global account state even before React observes a change", async () => {
    begin();
    state.auth = { user: { id: "actor-b" }, authConfirmed: true, actorRevision: 2 };
    await resolveTicket();
    expect(state.deliver).not.toHaveBeenCalled();
  });
  it("does not toast or refetch a rejected response after route unmount", async () => {
    const view = begin();
    view.unmount();
    await act(async () => finish({ ok: false, reason: "limit_reached" }));
    expect(state.deliver).not.toHaveBeenCalled();
    expect(state.refetch).not.toHaveBeenCalled();
  });
});
