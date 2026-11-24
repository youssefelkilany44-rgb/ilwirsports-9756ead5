/**
 * Spec 026 T071 (store audit finding 1) — a failed wishlist read must not be
 * reported as an empty wishlist. Telling a shopper "you haven't saved anything
 * yet" when the request failed is a lie, and it hides a real error.
 */
import "@testing-library/jest-dom/vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listWishlist: vi.fn() }));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
  Link: ({ to, children, ...rest }: any) => (
    <a href={String(to)} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store.functions", () => ({
  listWishlist: (...args: unknown[]) => mocks.listWishlist(...args),
  toggleWishlist: vi.fn(),
}));

vi.mock("@/lib/wishlist-alert-preferences.functions",()=>({setMyWishlistAlertPreferences:vi.fn()}));
import { Route } from "@/routes/_authenticated/wishlist";

const WishlistView = (Route as any).options.component as () => React.ReactElement;

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <WishlistView />
    </QueryClientProvider>,
  );
}

beforeEach(() => mocks.listWishlist.mockReset());
afterEach(() => cleanup());

describe("026 T071 wishlist read failure", () => {
  it("shows a failed read as an error with a retry, never as an empty wishlist", async () => {
    mocks.listWishlist.mockRejectedValueOnce(new Error("permission denied for table wishlists"));
    renderView();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load your wishlist.");
    expect(alert).not.toHaveTextContent(/permission denied/i);
    expect(screen.queryByText(/haven't saved anything yet/i)).toBeNull();
  });

  it("retries in place and then shows the real empty state", async () => {
    mocks.listWishlist.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce([]);
    renderView();

    fireEvent.click(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByText(/haven't saved anything yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still shows the empty state on a successful empty read", async () => {
    mocks.listWishlist.mockResolvedValueOnce([]);
    renderView();
    expect(await screen.findByText(/haven't saved anything yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
