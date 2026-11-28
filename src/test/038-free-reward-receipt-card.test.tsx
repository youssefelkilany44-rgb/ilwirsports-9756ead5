// @vitest-environment happy-dom
// Real receipt card, contract schemas and QueryClient; only auth and the
// authenticated server transport are mocked. No source-string assertions.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
const h = vi.hoisted(() => ({
  read: vi.fn(),
  lapsed: false,
  auth: { user: null as { id: string } | null, authConfirmed: true, actorRevision: 1 },
  live: null as {
    user: { id: string } | null;
    authConfirmed: boolean;
    actorRevision: number;
  } | null,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/free-reward.functions", () => ({ getMyFreeProductRewardReceipt: h.read }));
vi.mock("@/lib/auth", () => ({ useAuth: () => h.auth }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { getState: () => h.live ?? h.auth } }));
vi.mock("@/lib/auth-lapse", () => ({ useIsAuthLapsed: () => h.lapsed }));
import { FreeRewardReceiptCard } from "@/components/store/FreeRewardReceiptCard";
import { confirmedFreeClaimOrderId, rewardDetailsForClaimEmail } from "@/lib/store/free-reward-receipt-presentation";
import type { FreeRewardReceipt } from "@/lib/store/free-reward-receipt";

const USER = "11111111-1111-4111-8111-111111111111";
const ORDER = "aabbccdd-2222-4222-8222-222222222222";
const OTHER_ORDER = "33333333-3333-4333-8333-333333333333";
const GRANT = "44444444-4444-4444-8444-444444444444";
const OTHER_USER = "88888888-8888-4888-8888-888888888888";
const OTHER_GRANT = "99999999-9999-4999-8999-999999999999";
const codeFor = (id: string) => `IFR-${id.replace(/-/g, "").toUpperCase()}`;
type Grant = Extract<FreeRewardReceipt, { state: "grant" }>;
function grant(overrides: Partial<Grant> = {}): Grant {
  return {
    state: "grant",
    status: "available",
    grant_id: GRANT,
    source_claim_id: "55555555-5555-4555-8555-555555555555",
    source_order_id: ORDER,
    source_product_id: "66666666-6666-4666-8666-666666666666",
    issued_at: "2026-11-25T01:00:00.000Z",
    expires_at: "2026-12-16T01:00:00.000Z",
    percent: 5,
    code: codeFor(GRANT),
    currency: "MYR",
    policy_revision: "77777777-7777-4777-8777-777777777777",
    claim_order_id: null,
    claim_relation: "not_requested",
    cart_eligibility: "not_evaluated",
    ...overrides,
  };
}
const clients: QueryClient[] = [];
type Props = React.ComponentProps<typeof FreeRewardReceiptCard>;
function mount(props: Props = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  const tree = (next: Props) => (
    <QueryClientProvider client={client}>
      <FreeRewardReceiptCard {...next} />
    </QueryClientProvider>
  );
  const view = render(tree(props));
  return { client, rerender: (next: Props = props) => view.rerender(tree(next)) };
}
async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
}
beforeEach(() => {
  h.auth = { user: { id: USER }, authConfirmed: true, actorRevision: 1 };
  h.lapsed = false;
  h.live = null;
  h.read.mockReset().mockResolvedValue(grant());
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
});

describe("own-account issued reward receipt card", () => {
  it.each(["guest", "auth pending", "auth lapsed"])(
    "does not read or display an account receipt when %s",
    async (state) => {
      if (state === "guest") h.auth.user = null;
      if (state === "auth pending") h.auth.authConfirmed = false;
      if (state === "auth lapsed") h.lapsed = true;
      mount({ claimOrderId: ORDER });
      expect(
        screen.queryByRole("region", { name: "Your free-claim reward receipt" }),
      ).not.toBeInTheDocument();
      expect(h.read).not.toHaveBeenCalled();
    },
  );

  it("reads the library's own account receipt without a caller-supplied actor or order", async () => {
    const { client } = mount();
    await screen.findByText("Available on your account");
    expect(h.read).toHaveBeenCalledTimes(1);
    expect(h.read).toHaveBeenCalledWith({ data: {} });
    expect(client.getQueryData(["my-free-reward-receipt", USER, 1, null])).toEqual(grant());
    expect(screen.getByRole("heading", { name: "Your free-claim reward" })).toBeInTheDocument();
    expect(
      screen.getByText(/checkout checks item eligibility and any discount amount/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /apply|use reward|redeem/i }),
    ).not.toBeInTheDocument();
  });

  it("identifies this claim from the authenticated source relation and never presents a replay as newly issued", async () => {
    const receipt = grant({ claim_order_id: ORDER, claim_relation: "source_claim" });
    h.read.mockResolvedValue(receipt);
    const { client } = mount({ claimOrderId: ORDER.toUpperCase() });
    await screen.findByRole("heading", { name: "Reward linked to this claim" });
    expect(h.read).toHaveBeenCalledWith({ data: { claim_order_id: ORDER } });
    expect(client.getQueryData(["my-free-reward-receipt", USER, 1, ORDER])).toEqual(receipt);
    expect(screen.getByText("This reward belongs to this free claim.")).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Refresh reward receipt" }));
    await screen.findByRole("heading", { name: "Reward linked to this claim" });
    expect(h.read).toHaveBeenCalledTimes(2);
    expect(screen.getByText(codeFor(GRANT))).toBeInTheDocument();
    expect(
      screen.queryByText(/just earned|just issued|new reward|issued again/i),
    ).not.toBeInTheDocument();
  });

  it("distinguishes another claim without asserting that it predates the open order", async () => {
    h.read.mockResolvedValue(grant({ claim_order_id: OTHER_ORDER, claim_relation: "other_claim" }));
    mount({ claimOrderId: OTHER_ORDER });
    await screen.findByRole("heading", { name: "Your existing reward" });
    expect(
      screen.getByText("This reward came from another free claim on your account."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Reward linked to this claim" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/older reward|just earned|new reward/i)).not.toBeInTheDocument();
  });

  it("shows the issued discount, currency and exact original dates without recomputing expiry", async () => {
    const receipt = grant({
      percent: 10,
      currency: "SGD",
      issued_at: "2026-10-01T02:15:00+00:00",
      expires_at: "2026-10-08T02:15:00+00:00",
      status: "expired",
    });
    h.read.mockResolvedValue(receipt);
    const view = mount();
    await screen.findByText("Expired");
    expect(screen.getByText("10%")).toBeInTheDocument();
    expect(screen.getByText("SGD")).toBeInTheDocument();
    const times = Array.from(document.querySelectorAll("time"));
    expect(times.map((time) => time.dateTime)).toEqual([receipt.issued_at, receipt.expires_at]);
    expect(times.every((time) => time.textContent?.includes("MYT"))).toBe(true);
    expect(view.client.getQueryData(["my-free-reward-receipt", USER, 1, null])).toEqual(receipt);
  });

  it.each([
    ["reserved", "Reserved for a checkout"],
    ["reservation_review", "Reservation needs review"],
    ["redeemed", "First-purchase benefit used"],
    ["not_first_purchase", "First-purchase requirement not met"],
    ["source_unavailable", "Source claim needs review"],
  ] as const)(
    "renders authoritative %s state without offering another discount",
    async (status, label) => {
      h.read.mockResolvedValue(grant({ status }));
      mount();
      await screen.findByText(label);
      expect(screen.queryByText("Available on your account")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /apply|use reward|redeem/i }),
      ).not.toBeInTheDocument();
      if (status === "redeemed")
        expect(screen.getByText("Your first-purchase benefit has been used.")).toBeInTheDocument();
    },
  );

  it("renders absence only when the authenticated response explicitly reports none", async () => {
    h.read.mockResolvedValue({
      state: "none",
      claim_order_id: ORDER,
      cart_eligibility: "not_evaluated",
    });
    mount({ claimOrderId: ORDER });
    await screen.findByText("No free-claim reward is recorded for your account.");
    expect(screen.queryByText("Reward receipt unavailable")).not.toBeInTheDocument();
    expect(screen.queryByText(/Your free claim is still confirmed/)).not.toBeInTheDocument();
    expect(screen.queryByText("5%")).not.toBeInTheDocument();
  });

  it.each([
    "server unavailable",
    "transport error",
    "wrong claim",
    "wrong absent context",
    "extra private fields",
    "malformed reference",
  ])("keeps %s distinct from no reward and never exposes private data", async (failure) => {
    if (failure === "server unavailable")
      h.read.mockResolvedValue({ state: "unavailable", cart_eligibility: "not_evaluated" });
    if (failure === "transport error") h.read.mockRejectedValue(new Error("PRIVATE_COST_EVIDENCE"));
    if (failure === "wrong claim")
      h.read.mockResolvedValue(
        grant({ claim_order_id: OTHER_ORDER, claim_relation: "other_claim" }),
      );
    if (failure === "wrong absent context")
      h.read.mockResolvedValue({
        state: "none",
        claim_order_id: OTHER_ORDER,
        cart_eligibility: "not_evaluated",
      });
    if (failure === "extra private fields")
      h.read.mockResolvedValue({
        ...grant({ claim_order_id: ORDER, claim_relation: "source_claim" }),
        cost_evidence: "PRIVATE_COST_EVIDENCE",
        issued_targets: [{ unit_cost_cents: 87391 }],
      });
    if (failure === "malformed reference")
      h.read.mockResolvedValue(
        grant({ claim_order_id: ORDER, claim_relation: "source_claim", code: "IFR-INVALID" }),
      );
    mount({ claimOrderId: ORDER });
    await screen.findByText("Reward receipt unavailable");
    expect(
      screen.queryByText("No free-claim reward is recorded for your account."),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/PRIVATE_COST_EVIDENCE|87391/)).not.toBeInTheDocument();
    expect(screen.queryByText("5%")).not.toBeInTheDocument();
    expect(screen.queryByText(codeFor(GRANT))).not.toBeInTheDocument();
    expect(h.read).toHaveBeenCalledTimes(1);
  });

  it("recovers on the user's refresh after unavailable and does not assume absence", async () => {
    h.read
      .mockResolvedValueOnce({ state: "unavailable", cart_eligibility: "not_evaluated" })
      .mockResolvedValueOnce(grant());
    mount();
    await screen.findByText("Reward receipt unavailable");
    expect(h.read).toHaveBeenCalledTimes(1);
    await click(screen.getByRole("button", { name: "Refresh reward receipt" }));
    await screen.findByText("Available on your account");
    expect(h.read).toHaveBeenCalledTimes(2);
  });

  it("shows a loading state and prevents duplicate refresh while the read is pending", async () => {
    let finish!: (value: FreeRewardReceipt) => void;
    h.read.mockImplementationOnce(
      () =>
        new Promise<FreeRewardReceipt>((resolve) => {
          finish = resolve;
        }),
    );
    mount();
    await screen.findByText("Checking your reward receipt…");
    const refresh = screen.getByRole("button", { name: "Refresh reward receipt" });
    expect(refresh).toBeDisabled();
    await click(refresh);
    expect(h.read).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish(grant());
    });
    await screen.findByText("Available on your account");
  });

  it("removes a cached receipt immediately on account switch, sign-out or auth lapse", async () => {
    const view = mount();
    await screen.findByText(codeFor(GRANT));
    let finish!: (value: FreeRewardReceipt) => void;
    h.read.mockImplementationOnce(
      () =>
        new Promise<FreeRewardReceipt>((resolve) => {
          finish = resolve;
        }),
    );
    h.auth.user = { id: OTHER_USER };
    await act(async () => {
      view.rerender();
    });
    expect(screen.queryByText(codeFor(GRANT))).not.toBeInTheDocument();
    await screen.findByText("Checking your reward receipt…");
    await act(async () => {
      finish(grant({ grant_id: OTHER_GRANT, code: codeFor(OTHER_GRANT) }));
    });
    await screen.findByText(codeFor(OTHER_GRANT));
    expect(view.client.getQueryData(["my-free-reward-receipt", OTHER_USER, 1, null])).toMatchObject(
      { grant_id: OTHER_GRANT },
    );
    h.lapsed = true;
    await act(async () => {
      view.rerender();
    });
    expect(
      screen.queryByRole("region", { name: "Your free-claim reward receipt" }),
    ).not.toBeInTheDocument();
    h.lapsed = false;
    h.auth.user = null;
    await act(async () => {
      view.rerender();
    });
    expect(screen.queryByText(codeFor(OTHER_GRANT))).not.toBeInTheDocument();
    expect(
      h.read.mock.calls.every(
        ([request]) =>
          !Object.hasOwn(request.data, "user_id") && !Object.hasOwn(request.data, "actor"),
      ),
    ).toBe(true);
  });

  it("ignores a late response from a different claim instead of relabelling it as this claim", async () => {
    let oldFinish!: (value: FreeRewardReceipt) => void;
    h.read
      .mockImplementationOnce(
        () =>
          new Promise<FreeRewardReceipt>((resolve) => {
            oldFinish = resolve;
          }),
      )
      .mockResolvedValueOnce(grant({ claim_order_id: OTHER_ORDER, claim_relation: "other_claim" }));
    const view = mount({ claimOrderId: ORDER });
    await screen.findByText("Checking your reward receipt…");
    await act(async () => {
      view.rerender({ claimOrderId: OTHER_ORDER });
    });
    await screen.findByRole("heading", { name: "Your existing reward" });
    await act(async () => {
      oldFinish(grant({ claim_order_id: ORDER, claim_relation: "source_claim" }));
    });
    expect(screen.getByRole("heading", { name: "Your existing reward" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Reward linked to this claim" }),
    ).not.toBeInTheDocument();
    expect(h.read).toHaveBeenCalledTimes(2);
  });

  it("refuses a read when the canonical actor has changed before React commits", () => {
    h.live = { user: { id: OTHER_USER }, authConfirmed: true, actorRevision: 2 };
    mount();
    expect(h.read).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("region", { name: "Your free-claim reward receipt" }),
    ).not.toBeInTheDocument();
  });

  it.each(["resolve", "reject"] as const)(
    "isolates a prior actor revision's late %s for the same account",
    async (outcome) => {
      let resolveOld!: (value: FreeRewardReceipt) => void;
      let rejectOld!: (reason: Error) => void;
      h.read
        .mockImplementationOnce(
          () =>
            new Promise<FreeRewardReceipt>((resolve, reject) => {
              resolveOld = resolve;
              rejectOld = reject;
            }),
        )
        .mockResolvedValueOnce(grant({ status: "reserved" }));
      const view = mount();
      await screen.findByText("Checking your reward receipt…");
      h.auth.actorRevision = 2;
      await act(async () => {
        view.rerender();
      });
      await screen.findByText("Reserved for a checkout");
      expect(h.read).toHaveBeenCalledTimes(2);
      await act(async () => {
        if (outcome === "resolve") resolveOld(grant());
        else rejectOld(new Error("PRIVATE_OLD_SESSION_FAILURE"));
      });
      expect(screen.getByText("Reserved for a checkout")).toBeInTheDocument();
      expect(screen.queryByText("Available on your account")).not.toBeInTheDocument();
      expect(screen.queryByText("Reward receipt unavailable")).not.toBeInTheDocument();
      expect(screen.queryByText(/PRIVATE_OLD_SESSION_FAILURE/)).not.toBeInTheDocument();
      expect(view.client.getQueryData(["my-free-reward-receipt", USER, 2, null])).toMatchObject({
        status: "reserved",
      });
    },
  );

  it("blocks refresh from a prior render after the canonical actor changes", async () => {
    const view = mount();
    await screen.findByText("Available on your account");
    const button = screen.getByRole("button", { name: "Refresh reward receipt" });
    h.live = { user: { id: OTHER_USER }, authConfirmed: true, actorRevision: 2 };
    await click(button);
    expect(h.read).toHaveBeenCalledTimes(1);
    await act(async () => {
      view.rerender();
    });
    expect(
      screen.queryByRole("region", { name: "Your free-claim reward receipt" }),
    ).not.toBeInTheDocument();
  });

  it("fails closed for invalid claim context without making an account-wide fallback read", async () => {
    mount({ claimOrderId: "invalid-order" });
    await screen.findByText("Reward receipt unavailable");
    expect(screen.getByRole("button", { name: "Refresh reward receipt" })).toBeDisabled();
    expect(h.read).not.toHaveBeenCalled();
  });
});

describe("claim-success receipt presentation gate", () => {
  const confirmed = {
    order_id: ORDER,
    status: "paid",
    payment_status: null,
    payment_mode: "free",
    total_cents: 0,
  };
  it.each(["paid", "packed", "shipped", "delivered"])(
    "accepts the exact returned free order in %s state",
    (status) => {
      expect(confirmedFreeClaimOrderId({ ...confirmed, status }, ORDER)).toBe(ORDER);
    },
  );
  it.each([
    undefined,
    {},
    { ...confirmed, order_id: OTHER_ORDER },
    { ...confirmed, payment_mode: "live" },
    { ...confirmed, payment_mode: "sandbox" },
    { ...confirmed, total_cents: 1 },
    { ...confirmed, total_cents: "0" },
    { ...confirmed, status: "pending" },
    { ...confirmed, status: "refunded" },
    { ...confirmed, status: "cancelled" },
    { ...confirmed, payment_status: "failed" },
    { ...confirmed, payment_status: "pending" },
  ])(
    "does not mount reward context from an unconfirmed, mismatched or non-free order %#",
    (order) => {
      expect(confirmedFreeClaimOrderId(order, ORDER)).toBeNull();
    },
  );
  it("requires a valid requested order identity rather than treating missing context as library mode", () => {
    expect(confirmedFreeClaimOrderId(confirmed, undefined)).toBeNull();
    expect(confirmedFreeClaimOrderId(confirmed, "invalid-order")).toBeNull();
  });
});

describe("R103 quiet customer reward panel", () => {
  it("does not render a technical error panel for an optional unavailable reward", async () => {
    h.read.mockResolvedValue({ state: "unavailable", cart_eligibility: "not_evaluated" });
    const { client } = mount({ quiet: true });
    await act(async () => { await client.getQueryCache().findAll()[0]?.promise; });
    expect(screen.queryByRole("region", { name: "Your free-claim reward receipt" })).toBeNull();
  });
  it("keeps verified rewards visible without a manual refresh button", async () => {
    mount({ quiet: true });
    await screen.findByText("Available on your account");
    expect(screen.queryByRole("button", { name: "Refresh reward receipt" })).toBeNull();
  });
});

describe("R125 customer reward actions",()=>{
  it("shows the actual code openly, copies it only for the current actor, and links to the store",async()=>{
    const writeText=vi.fn().mockResolvedValue(undefined);
    const old=Object.getOwnPropertyDescriptor(navigator,"clipboard");
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText}});
    try{
      mount({quiet:true});
      const code=await screen.findByTestId("issued-free-reward-code");
      expect(code.textContent).toBe(codeFor(GRANT));
      expect(screen.getByText("Save 5% on your first eligible paid purchase")).toBeInTheDocument();
      const button=screen.getByRole("button",{name:"Copy discount code"});
      await click(button);
      expect(writeText).toHaveBeenCalledExactlyOnceWith(codeFor(GRANT));
      expect(await screen.findByText("Discount code copied.")).toBeInTheDocument();
      expect(screen.getByRole("link",{name:"Explore the store"})).toHaveAttribute("href","/store");
      h.live={user:{id:OTHER_USER},authConfirmed:true,actorRevision:2};
      await click(button);
      expect(writeText).toHaveBeenCalledTimes(1);
    }finally{if(old)Object.defineProperty(navigator,"clipboard",old);else Reflect.deleteProperty(navigator,"clipboard");}
  });
  it("does not offer an expired code as available for shopping",async()=>{
    h.read.mockResolvedValue(grant({status:"expired"}));mount({quiet:true});
    await screen.findByText("Expired");
    expect(screen.queryByRole("button",{name:"Copy discount code"})).toBeNull();
    expect(screen.queryByRole("link",{name:"Explore the store"})).toBeNull();
  });
  it("keeps other claims, used codes and invalid payloads out of the transactional reward email",()=>{
    const source=grant({claim_order_id:ORDER,claim_relation:"source_claim"});
    expect(rewardDetailsForClaimEmail(source,ORDER)).toEqual({percent:5,code:codeFor(GRANT),expires_at:source.expires_at});
    expect(rewardDetailsForClaimEmail({...source,status:"redeemed"},ORDER)).toBeUndefined();
    expect(rewardDetailsForClaimEmail({...source,claim_order_id:OTHER_ORDER,claim_relation:"other_claim"},OTHER_ORDER)).toBeUndefined();
    expect(rewardDetailsForClaimEmail({...source,code:"ILWIR10"},ORDER)).toBeUndefined();
    expect(rewardDetailsForClaimEmail(source,OTHER_ORDER)).toBeUndefined();
  });
});
