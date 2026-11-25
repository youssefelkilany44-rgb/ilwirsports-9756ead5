import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClubCardData } from "@/lib/club-directory";
const h = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    auth: { user: null as { id: string } | null, authConfirmed: true, actorRevision: 0 },
    listeners,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publicRead: vi.fn(),
    browse: vi.fn(),
    mine: vi.fn(),
  };
});
vi.mock("@/lib/auth", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useAuth: () =>
      useSyncExternalStore(
        h.subscribe,
        () => h.auth,
        () => h.auth,
      ),
  };
});
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (config: unknown) => config,
  Link: ({
    to,
    children,
    className,
  }: {
    to: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/clubs.functions", () => ({
  listPublicClubs: h.publicRead,
  listClubs: h.browse,
  listMyClubs: h.mine,
}));
vi.mock("@/components/feature/FeatureGate", () => ({
  FeatureGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/ReportingErrorBoundary", () => ({
  ReportingErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/seo/HubFaq", () => ({ HubFaq: () => null }));
vi.mock("@/components/membership/MembershipEntry", () => ({ MembershipInlineBanner: () => null }));
vi.mock("@/components/layout/FloatingActionButton", () => ({ FloatingActionButton: () => null }));
vi.mock("@/hooks/use-ask-pill-above-fab", () => ({ useAskPillAboveFab: () => {} }));
vi.mock("@/hooks/use-debounce", () => ({ useDebounce: (value: unknown) => value }));
vi.mock("@/components/AuthLapseEmpty", () => ({ AuthLapseEmpty: () => <p>Session expired</p> }));
vi.mock("@/components/ui/empty-state", () => ({
  ErrorState: ({ title, action }: { title: string; action: React.ReactNode }) => (
    <div role="alert">
      {title}
      {action}
    </div>
  ),
}));
vi.mock("@/components/clubs/ClubCard", () => ({
  ClubCard: ({ club }: { club: ClubCardData }) => (
    <article>
      {club.name}
      <span>{club.next_session?.title}</span>
    </article>
  ),
}));
import { Route } from "@/routes/_tabs.clubs";
import { clearAuthLapse, isAuthLapsed, markAuthLapse } from "@/lib/auth-lapse";
const Page = (Route as unknown as { component: React.ComponentType }).component;
const actor = "03000000-0000-4000-8000-000000000001";
function card(name: string): ClubCardData {
  return { id: name, name, listing_kind: "community" };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
}
function viewer(id: string | null, revision: number, confirmed = true) {
  h.auth = { user: id ? { id } : null, authConfirmed: confirmed, actorRevision: revision };
  h.listeners.forEach((listener) => listener());
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const result = render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  return { ...result, client };
}
beforeEach(() => {
  h.auth = { user: null, authConfirmed: true, actorRevision: 0 };
  h.publicRead.mockReset().mockResolvedValue([card("Public chapter")]);
  h.browse.mockReset().mockResolvedValue([card("Signed-in browse")]);
  h.mine.mockReset().mockResolvedValue([card("My chapter")]);
  clearAuthLapse();
});
afterEach(() => {
  cleanup();
  h.listeners.clear();
});
describe("public Clubs query selection and account isolation", () => {
  it("uses anonymous discovery for guests on Explore and Hubs without protected calls", async () => {
    const view = mount();
    await screen.findByText("Public chapter");
    expect(h.publicRead).toHaveBeenCalledWith({ data: { kind: "community" } });
    fireEvent.click(screen.getAllByRole("tab")[2]);
    await waitFor(() => expect(h.publicRead).toHaveBeenCalledWith({ data: { kind: "directory" } }));
    fireEvent.click(screen.getAllByRole("tab")[0]);
    expect(h.browse).not.toHaveBeenCalled();
    expect(h.mine).not.toHaveBeenCalled();
    expect(isAuthLapsed()).toBe(false);
    view.client.clear();
  });
  it("keeps guest browse working when a prior private session has lapsed", async () => {
    markAuthLapse();
    expect(isAuthLapsed()).toBe(true);
    const view = mount();
    await screen.findByText("Public chapter");
    expect(h.publicRead).toHaveBeenCalledTimes(1);
    expect(h.browse).not.toHaveBeenCalled();
    expect(screen.queryByText("Session expired")).toBeNull();
    fireEvent.click(screen.getAllByRole("tab")[0]);
    expect(screen.getByText("Session expired")).toBeInTheDocument();
    view.client.clear();
  });
  it("uses only the public reader while auth is unconfirmed, then restores protected reads", async () => {
    h.auth = { user: { id: actor }, authConfirmed: false, actorRevision: 0 };
    const view = mount();
    await screen.findByText("Public chapter");
    expect(h.browse).not.toHaveBeenCalled();
    expect(h.mine).not.toHaveBeenCalled();
    act(() => viewer(actor, 0));
    await screen.findByText("Signed-in browse");
    expect(h.browse).toHaveBeenCalledTimes(1);
    expect(h.mine).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole("tab")[0]);
    await screen.findByText("My chapter");
    view.client.clear();
  });
  it("does not expose a caller's cached cards after sign-out", async () => {
    h.auth = { user: { id: actor }, authConfirmed: true, actorRevision: 0 };
    const view = mount();
    await screen.findByText("Signed-in browse");
    act(() => viewer(null, 1));
    await screen.findByText("Public chapter");
    expect(screen.queryByText("Signed-in browse")).toBeNull();
    fireEvent.click(screen.getAllByRole("tab")[0]);
    expect(screen.queryByText("My chapter")).toBeNull();
    expect(h.mine).toHaveBeenCalledTimes(1);
    view.client.clear();
  });
  it("does not reuse a delayed old actor response after A→B→A", async () => {
    const old = deferred<ClubCardData[]>();
    h.auth = { user: { id: actor }, authConfirmed: true, actorRevision: 0 };
    h.browse.mockReturnValueOnce(old.promise).mockResolvedValue([card("Current actor epoch")]);
    const view = mount();
    await waitFor(() => expect(h.browse).toHaveBeenCalledTimes(1));
    act(() => {
      viewer("03000000-0000-4000-8000-000000000002", 1);
      viewer(actor, 2);
    });
    await screen.findByText("Current actor epoch");
    await act(async () => old.resolve([card("Obsolete caller result")]));
    expect(screen.queryByText("Obsolete caller result")).toBeNull();
    expect(h.browse).toHaveBeenCalledTimes(2);
    view.client.clear();
  });
  it("keeps a public read failure visible and retries the public source", async () => {
    h.publicRead.mockRejectedValueOnce(new Error("Clubs could not be loaded. Try again."));
    const view = mount();
    const alert = await screen.findByRole("alert");
    expect(isAuthLapsed()).toBe(false);
    fireEvent.click(alert.querySelector("button")!);
    await screen.findByText("Public chapter");
    expect(h.publicRead).toHaveBeenCalledTimes(2);
    expect(h.browse).not.toHaveBeenCalled();
    view.client.clear();
  });
  it("retries the member source for a failed Mine tab instead of the browse query", async () => {
    h.auth = { user: { id: actor }, authConfirmed: true, actorRevision: 0 };
    h.mine.mockRejectedValueOnce(new Error("Memberships unavailable"));
    const view = mount();
    await screen.findByText("Signed-in browse");
    fireEvent.click(screen.getAllByRole("tab")[0]);
    const alert = await screen.findByRole("alert");
    fireEvent.click(alert.querySelector("button")!);
    await screen.findByText("My chapter");
    expect(h.mine).toHaveBeenCalledTimes(2);
    expect(h.browse).toHaveBeenCalledTimes(1);
    view.client.clear();
  });
});
