import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const h = vi.hoisted(() => ({
  reward: vi.fn(),
  products: vi.fn(),
  copy: vi.fn(),
  user: { id: "account-a" } as { id: string } | null,
  confirmed: true,
  epoch: 0,
  token: "fixture-session-a",
  network: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: h.user,
    authConfirmed: h.confirmed,
    actorRevision: h.epoch,
  }),
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => ({
      authConfirmed: h.confirmed,
      user: h.user,
      actorRevision: h.epoch,
      session: h.user ? { user: h.user, access_token: h.token } : null,
    }),
  },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to: _,
    params,
    children,
    ...props
  }: {
    to?: string;
    params: { slug: string };
    children: React.ReactNode;
  }) => (
    <a href={"/product/" + params.slug} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/store/free-reward-customer.functions", () => ({
  getMyClaimRewardStatus: h.reward,
}));
vi.mock("@/lib/store.functions", () => ({ listProducts: h.products }));
import { FreeClaimSuccess } from "@/components/store/FreeClaimSuccess";
import { isVerifiedFreeClaimReceipt } from "@/lib/store/free-claim-success";
const code = "IFR-" + "A".repeat(32);
const reward = {
  status: "available" as const,
  grant_id: "11111111-1111-4111-8111-111111111111",
  source_product_id: "22222222-2222-4222-8222-222222222222",
  source_claim_id: "33333333-3333-4333-8333-333333333333",
  percent: 5 as const,
  code,
  expires_at: "2026-12-25T12:00:00Z",
  currency: "MYR",
  amount_cents: 0,
  policy_revision: "44444444-4444-4444-8444-444444444444",
  effective_policy_revision: "44444444-4444-4444-8444-444444444444",
};
const clients: QueryClient[] = [];
const oldClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
const actions = { onReviewBag: vi.fn(), onOrders: vi.fn() };
function page(showAccountReward = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  clients.push(client);
  return {
    client,
    get element() {
      return (
        <QueryClientProvider client={client}>
          <FreeClaimSuccess
            orderId="receipt-one"
            showAccountReward={showAccountReward}
            {...actions}
          />
        </QueryClientProvider>
      );
    },
  };
}
beforeEach(() => {
  vi.clearAllMocks();
  h.user = { id: "account-a" };
  h.confirmed = true;
  h.epoch = 0;
  h.token = "fixture-session-a";
  h.network.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", h.network);
  h.reward.mockReset().mockResolvedValue(reward);
  h.products.mockReset().mockResolvedValue([]);
  h.copy.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: h.copy },
  });
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.unstubAllGlobals();
  if (oldClipboard) Object.defineProperty(navigator, "clipboard", oldClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});
describe("verified free-order display gate", () => {
  it("requires an authoritative free mode, zero total and settled receipt", () => {
    expect(
      isVerifiedFreeClaimReceipt({
        payment_mode: "free",
        total_cents: 0,
        status: "paid",
      }),
    ).toBe(true);
    expect(
      isVerifiedFreeClaimReceipt({
        payment_mode: "free",
        total_cents: 0,
        status: "delivered",
      }),
    ).toBe(true);
    for (const receipt of [
      { payment_mode: "sandbox", total_cents: 0, status: "paid" },
      { payment_mode: "live", total_cents: 0, status: "paid" },
      { total_cents: 0, status: "paid" },
      { payment_mode: "free", total_cents: 10, status: "paid" },
      { payment_mode: "free", total_cents: 0, status: "pending" },
      {
        payment_mode: "free",
        total_cents: 0,
        status: "paid",
        payment_status: "refunded",
      },
    ])
      expect(isVerifiedFreeClaimReceipt(receipt)).toBe(false);
  });
});
describe("free claim account reward", () => {
  it("shows actual terms, copies only on request, and reviews the canonical bag without declaring an applied amount", async () => {
    const { element } = page();
    const view = render(element);
    expect(await screen.findByText("5% account reward")).toBeInTheDocument();
    expect(screen.getByLabelText("Your account reward code")).toHaveValue(code);
    expect(view.container.querySelector("time")?.dateTime).toBe(reward.expires_at);
    expect(view.container.textContent).toContain("MYT");
    expect(h.copy).not.toHaveBeenCalled();
    expect(screen.getByRole("region", { name: "Your account reward" })).toBeInTheDocument();
    expect(h.reward).toHaveBeenCalledTimes(1);
    expect(h.reward.mock.calls[0][0]?.data).toBeUndefined();
    expect(view.container.textContent).not.toMatch(
      /new reward|this claim (earned|granted)|reward from this order/i,
    );
    expect(view.container.textContent).not.toContain("ILWIR10");
    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    await screen.findByText("Reward code copied.");
    expect(h.copy).toHaveBeenCalledWith(code);
    fireEvent.click(screen.getByRole("button", { name: "Review reward in bag" }));
    expect(actions.onReviewBag).toHaveBeenCalledTimes(1);
    expect(window.location.href).not.toContain(code);
  });
  it("offers manual copy when the clipboard is unavailable", async () => {
    h.copy.mockRejectedValueOnce(new Error("denied"));
    render(page().element);
    fireEvent.click(await screen.findByRole("button", { name: "Copy code" }));
    expect(
      await screen.findByText(/Select the code above and copy it manually/),
    ).toBeInTheDocument();
  });
  it.each([
    ["reserved", "Reserved for an existing order"],
    ["reservation_review", "Reservation needs review"],
    ["redeemed", "Reward already used"],
    ["expired", "Reward expired"],
    ["not_first_purchase", "First purchase requirement not met"],
    ["policy_changed", "Reward currently unavailable"],
    ["source_unavailable", "Original claim needs review"],
    ["ineligible_cart", "Not eligible for this bag"],
  ])("renders %s without an available-reward action", async (status, title) => {
    h.reward.mockResolvedValue({ ...reward, status });
    render(page().element);
    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review reward in bag" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy code" })).toBeNull();
  });
  it("never substitutes a public code for no grant", async () => {
    h.reward.mockResolvedValue({ status: "none", amount_cents: 0 });
    const view = render(page().element);
    await screen.findByText("No account reward is currently available.");
    expect(screen.queryByLabelText("Your account reward code")).toBeNull();
    expect(view.container.textContent).not.toContain("ILWIR10");
  });
  it("shows recoverable read failure while keeping the receipt flow independent", async () => {
    h.reward.mockRejectedValueOnce(new Error("private database detail"));
    const view = render(page().element);
    await screen.findByText(
      "We could not check your reward. Your claim confirmation is unchanged.",
    );
    expect(view.container.textContent).not.toContain("private database detail");
    h.reward.mockResolvedValue(reward);
    fireEvent.click(screen.getByRole("button", { name: "Retry reward check" }));
    await screen.findByText("5% account reward");
  });
  it("hides the previous actor's grant immediately and does not query while auth is unresolved or signed out", async () => {
    const p = page();
    const view = render(p.element);
    await screen.findByText("5% account reward");
    let resolve!: (value: unknown) => void;
    h.reward.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    h.user = { id: "account-b" };
    h.epoch++;
    view.rerender(p.element);
    expect(screen.queryByLabelText("Your account reward code")).toBeNull();
    await waitFor(() => expect(h.reward).toHaveBeenCalledTimes(2));
    await act(async () => resolve({ ...reward, code: "IFR-" + "B".repeat(32), percent: 10 }));
    await screen.findByText("10% account reward");
    h.confirmed = false;
    view.rerender(p.element);
    expect(screen.queryByLabelText("Your account reward code")).toBeNull();
    h.user = null;
    h.confirmed = true;
    view.rerender(p.element);
    expect(h.reward).toHaveBeenCalledTimes(2);
  });
  it("scopes a returning account to its new epoch and discards the earlier unresolved grant", async () => {
    let finishOld!: (value: unknown) => void;
    h.reward.mockImplementationOnce(
      () =>
        new Promise((done) => {
          finishOld = done;
        }),
    );
    const p = page();
    const view = render(p.element);
    await waitFor(() => expect(h.reward).toHaveBeenCalledTimes(1));
    h.epoch += 2;
    h.reward.mockResolvedValue({
      ...reward,
      code: "IFR-" + "C".repeat(32),
      percent: 10,
    });
    view.rerender(p.element);
    await screen.findByText("10% account reward");
    await act(async () => finishOld(reward));
    expect(screen.queryByText("5% account reward")).toBeNull();
    expect(screen.getByLabelText("Your account reward code")).toHaveValue("IFR-" + "C".repeat(32));
    expect(
      p.client.getQueryData(["my-free-claim-reward", "account-a", 0, "receipt-one"]),
    ).not.toEqual(expect.objectContaining({ code }));
  });
  it("does not request an account reward from a guest receipt", async () => {
    h.user = null;
    render(page(false).element);
    await waitFor(() => expect(h.products).toHaveBeenCalledTimes(1));
    expect(h.reward).not.toHaveBeenCalled();
  });
  it("suggests at most four real paid sellable products without promising reward eligibility", async () => {
    const product = (n: number) => ({
      id: "p" + n,
      slug: "product-" + n,
      title: "Paid product " + n,
      price_cents: 2000,
      currency: "MYR",
      product_kind: "physical",
      product_variants: [{ id: "v" + n, available: 5, stock: 5 }],
    });
    h.products.mockResolvedValue([
      { ...product(0), price_cents: 0 },
      { ...product(9), product_variants: [{ available: 0, stock: 0 }] },
      ...Array.from({ length: 5 }, (_, n) => product(n + 1)),
    ]);
    render(page(false).element);
    const section = await screen.findByRole("region", {
      name: "Explore paid products",
    });
    expect(section.querySelectorAll("a")).toHaveLength(4);
    expect(section.textContent).not.toContain("Paid product 0");
    expect(section.textContent).not.toContain("Paid product 9");
    expect(section.textContent).not.toContain("Paid product 5");
    expect(
      screen.getByText("Reward eligibility and savings are checked in your bag."),
    ).toBeInTheDocument();
    expect(h.products).toHaveBeenCalledWith({ data: { limit: 12 } });
  });
});

type RewardEmissionOptions = { fetch?: typeof globalThis.fetch; signal?: AbortSignal };
function delayRewardEmission() {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  h.reward.mockImplementationOnce(async (options?: RewardEmissionOptions) => {
    await gate;
    await (options?.fetch ?? globalThis.fetch)(
      "https://app.example.test/_serverFn/account-reward",
      {
        headers: { Authorization: "Bearer " + h.token },
        signal: options?.signal,
      },
    );
    return reward;
  });
  return release;
}
describe("account reward actual request emission", () => {
  it("blocks an earlier account epoch before delayed reward middleware sends", async () => {
    const release = delayRewardEmission();
    render(page().element);
    await waitFor(() => expect(h.reward).toHaveBeenCalledTimes(1));
    h.epoch += 2;
    await act(async () => release());
    expect(h.network).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Your account reward code")).toBeNull();
  });

  it("uses the query cancellation signal to stop a read whose receipt view unmounted", async () => {
    const release = delayRewardEmission();
    const view = render(page().element);
    await waitFor(() => expect(h.reward).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => release());
    expect(h.network).not.toHaveBeenCalled();
  });

  it("allows a refreshed same-account reward read without changing the server-owned result", async () => {
    const release = delayRewardEmission();
    render(page().element);
    await waitFor(() => expect(h.reward).toHaveBeenCalledTimes(1));
    h.token = "fixture-refreshed-session";
    await act(async () => release());
    expect(await screen.findByText("5% account reward")).toBeInTheDocument();
    expect(h.network).toHaveBeenCalledTimes(1);
    expect(new Headers(h.network.mock.calls[0][1].headers).get("authorization")).toBe(
      "Bearer fixture-refreshed-session",
    );
    expect(screen.getByLabelText("Your account reward code")).toHaveValue(code);
  });
});
