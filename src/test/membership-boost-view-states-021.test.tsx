// 021 T052 / PIP 09-08 — a failed boost read is never shown as "no boost". Absence is confirmed only when the server
// answers null. The banner and the details card both say the status is unknown, and offer a retry.
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderInLocale } from "./support/locale-provider";

const mocks = vi.hoisted(() => ({ boostFn: vi.fn() }));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return { ...actual, useServerFn: () => mocks.boostFn };
});
vi.mock("@/lib/store-boosts.functions", () => ({ getMyActiveBoost: vi.fn() }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { id: "user-1" } }) }));

import { BoostBanner, MY_ACTIVE_BOOST_KEY, myActiveBoostQueryKey } from "@/components/store/BoostBanner";
import { BoostDetailsCard } from "@/components/store/BoostDetailsCard";

const BOOST = { id: "b1", multiplier: 2, expiresAt: "2099-01-01T00:00:00Z", source: "store", orderId: "o1", msRemaining: 1 };

function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderInLocale(<QueryClientProvider client={client}>{ui}</QueryClientProvider>, "en");
}

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });

beforeEach(() => {
  mocks.boostFn.mockReset();
});
afterEach(() => {
  cleanup();
});

describe("021 T052 · PIP 09-08 · a read failure is not 'no boost'", () => {
  it("BoostBanner with nothing cached shows the unavailable notice and a retry, not silence", async () => {
    mocks.boostFn.mockRejectedValue(new Error("boost read failed"));
    renderWithClient(<BoostBanner />);

    expect(await screen.findByTestId("boost-unavailable")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Boost status unavailable");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText(/BOOSTED/)).toBeNull();
  });

  it("a confirmed null from the server renders no boost and no unavailable notice", async () => {
    mocks.boostFn.mockResolvedValue(null);
    renderWithClient(<BoostBanner />);

    await vi.waitFor(() => expect(mocks.boostFn).toHaveBeenCalledTimes(1));
    await settle();
    expect(screen.queryByTestId("boost-unavailable")).toBeNull();
    expect(screen.queryByText(/BOOSTED/)).toBeNull();
  });

  it("an active boost from the server shows its multiplier, and no unavailable notice", async () => {
    mocks.boostFn.mockResolvedValue(BOOST);
    renderWithClient(<BoostBanner />);

    expect(await screen.findByText("BOOSTED x2")).toBeInTheDocument();
    expect(screen.queryByTestId("boost-unavailable")).toBeNull();
  });

  it("Try again asks the server again and shows the boost once the read succeeds", async () => {
    mocks.boostFn.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce(BOOST);
    const user = userEvent.setup();
    renderWithClient(<BoostBanner />);

    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect(await screen.findByText("BOOSTED x2")).toBeInTheDocument();
    expect(mocks.boostFn).toHaveBeenCalledTimes(2);
  });

  it("BoostDetailsCard shows the same unavailable notice on a failed read", async () => {
    mocks.boostFn.mockRejectedValue(new Error("down"));
    renderWithClient(<BoostDetailsCard />);

    expect(await screen.findByTestId("boost-unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("BoostDetailsCard renders nothing on a confirmed absence", async () => {
    mocks.boostFn.mockResolvedValue(null);
    renderWithClient(<BoostDetailsCard />);

    await vi.waitFor(() => expect(mocks.boostFn).toHaveBeenCalledTimes(1));
    await settle();
    expect(screen.queryByTestId("boost-unavailable")).toBeNull();
    expect(screen.queryByText(/BOOSTED/)).toBeNull();
  });

  it("the boost query is per account: a switched or signed-out account never reuses another account's key", () => {
    expect(myActiveBoostQueryKey("user-a")).not.toEqual(myActiveBoostQueryKey("user-b"));
    expect(myActiveBoostQueryKey(null)).toEqual([...MY_ACTIVE_BOOST_KEY, "anonymous"]);
    // Prefix invalidation on MY_ACTIVE_BOOST_KEY still reaches every account's entry.
    expect(myActiveBoostQueryKey("user-a").slice(0, MY_ACTIVE_BOOST_KEY.length)).toEqual([...MY_ACTIVE_BOOST_KEY]);
  });
});
