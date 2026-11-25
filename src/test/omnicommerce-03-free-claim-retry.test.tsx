import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const h = vi.hoisted(() => ({
  claim: vi.fn(),
  add: vi.fn(),
  preview: vi.fn(),
  navigate: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  actorId: "account-a" as string | null,
  epoch: 0,
  token: "fixture-session-a",
  network: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => ({
      authConfirmed: true,
      user: h.actorId ? { id: h.actorId } : null,
      actorRevision: h.epoch,
      session: h.actorId ? { user: { id: h.actorId }, access_token: h.token } : null,
    }),
  },
}));
vi.mock("@/lib/store/free-claim.functions", () => ({
  claimFreeProduct: h.claim,
  FREE_CLAIM_GENERIC_ERROR: "Generic claim failure",
  freeClaimErrorMessage: (error: unknown) =>
    error instanceof Error && error.message === "OUT_OF_STOCK"
      ? "This free item is fully claimed."
      : "Generic claim failure",
}));
vi.mock("@/lib/cart.functions", () => ({ addToCart: h.add }));
vi.mock("@/lib/store-preview.functions", () => ({
  addPreviewCartItem: h.preview,
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/commerce-events", () => ({ trackAddToCart: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
import { useAddToCartFlow, type ClaimFreeInput } from "@/components/store/useAddToCartFlow";
import { prepareFreeClaimAttempt } from "@/lib/store/free-claim-attempt";
const input: ClaimFreeInput = {
  productId: "11111111-1111-4111-8111-111111111111",
  variantId: "22222222-2222-4222-8222-222222222222",
  slug: "free-guide",
  email: null,
  shipping: null,
};
const receipt = {
  order_id: "33333333-3333-4333-8333-333333333333",
  guest_token: null,
};
const clients: QueryClient[] = [];
function hook() {
  const qc = new QueryClient();
  clients.push(qc);
  return renderHook(
    ({ user }: { user: { id: string } | null }) =>
      useAddToCartFlow({
        source: "live",
        mode: "real",
        user,
        navigate: h.navigate,
        qc,
      }),
    {
      initialProps: { user: { id: "account-a" } as { id: string } | null },
      wrapper: ({ children }: React.PropsWithChildren) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      ),
    },
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  h.actorId = "account-a";
  h.epoch = 0;
  h.token = "fixture-session-a";
  h.network.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", h.network);
  h.claim.mockReset().mockResolvedValue(receipt);
  h.navigate.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  vi.unstubAllGlobals();
});
describe("stable client free-claim recovery", () => {
  it("retries an uncertain transport with the same immutable key and confirms only the returned receipt", async () => {
    const view = hook();
    h.claim.mockRejectedValueOnce(new TypeError("network lost"));
    let first: unknown, second: unknown;
    await act(async () => {
      first = await view.result.current.claimFree(input);
    });
    expect(first).toEqual({
      status: "failed",
      message: "We have not confirmed this claim yet. Retry to check the same request.",
    });
    const sent = h.claim.mock.calls[0][0].data;
    await act(async () => {
      second = await view.result.current.claimFree(input);
    });
    expect(h.claim.mock.calls[1][0].data).toEqual(sent);
    expect(second).toEqual({ status: "claimed", orderId: receipt.order_id });
    expect(h.navigate).toHaveBeenCalledTimes(1);
    expect(h.add).not.toHaveBeenCalled();
    expect(h.preview).not.toHaveBeenCalled();
  });
  it("renders pending state and suppresses a duplicate click while the claim is unresolved", async () => {
    let resolve!: (value: typeof receipt) => void;
    h.claim.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const view = hook();
    let pending: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    expect(view.result.current.isClaimPending).toBe(true);
    expect(view.result.current.isPending).toBe(true);
    await act(async () => {
      expect(await view.result.current.claimFree(input)).toBeNull();
    });
    expect(h.claim).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve(receipt);
      await pending!;
    });
    expect(view.result.current.isClaimPending).toBe(false);
  });
  it("does not send changed shipping for an uncertain attempt", async () => {
    const view = hook();
    const original = {
      ...input,
      shipping: {
        name: "Guest",
        address: "Original address",
        city: "KL",
        postcode: "50000",
      },
    };
    h.claim.mockRejectedValueOnce(new TypeError("network lost"));
    await act(async () => {
      await view.result.current.claimFree(original);
    });
    let result: unknown;
    await act(async () => {
      result = await view.result.current.claimFree({
        ...original,
        shipping: { ...original.shipping, address: "New address" },
      });
    });
    expect(result).toMatchObject({
      status: "failed",
      message: expect.stringContaining("original details"),
    });
    expect(h.claim).toHaveBeenCalledTimes(1);
    await act(async () => {
      await view.result.current.claimFree(original);
    });
    expect(h.claim.mock.calls[1][0].data).toEqual(h.claim.mock.calls[0][0].data);
  });
  it("refuses late receipt/navigation after an A-to-B-to-A actor transition", async () => {
    let resolve!: (value: typeof receipt) => void;
    h.claim.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const view = hook();
    let pending: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    const oldKey = h.claim.mock.calls[0][0].data.idempotency_key;
    h.actorId = "account-b";
    h.epoch++;
    view.rerender({ user: { id: "account-b" } });
    h.actorId = "account-a";
    h.epoch++;
    view.rerender({ user: { id: "account-a" } });
    let oldResult: unknown;
    await act(async () => {
      resolve(receipt);
      oldResult = await pending!;
    });
    expect(oldResult).toBeNull();
    expect(h.navigate).not.toHaveBeenCalled();
    await act(async () => {
      await view.result.current.claimFree(input);
    });
    expect(h.claim.mock.calls[1][0].data.idempotency_key).not.toBe(oldKey);
  });
  it("does not report a confirmed claim as failed when receipt navigation rejects", async () => {
    h.navigate.mockRejectedValueOnce(new Error("router unavailable"));
    const view = hook();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.claimFree(input);
    });
    expect(result).toEqual({ status: "claimed", orderId: receipt.order_id });
    expect(h.success).toHaveBeenCalledWith(
      "Your claim is confirmed.",
      expect.objectContaining({
        action: expect.objectContaining({ label: "Open receipt" }),
      }),
    );
    expect(h.error).not.toHaveBeenCalled();
  });
  it("keeps a guest email in the uncertain payload instead of treating an email edit as a new holder", async () => {
    const view = hook();
    h.actorId = null;
    h.epoch++;
    view.rerender({ user: null });
    const guest = { ...input, email: " Guest@Example.com " };
    h.claim.mockRejectedValueOnce(new TypeError("network lost"));
    await act(async () => {
      await view.result.current.claimFree(guest);
    });
    let changed: unknown;
    await act(async () => {
      changed = await view.result.current.claimFree({
        ...guest,
        email: "other@example.com",
      });
    });
    expect(changed).toMatchObject({
      status: "failed",
      message: expect.stringContaining("original details"),
    });
    expect(h.claim).toHaveBeenCalledTimes(1);
    h.claim.mockResolvedValueOnce({
      ...receipt,
      guest_token: "verified-receipt-token",
    });
    await act(async () => {
      await view.result.current.claimFree({
        ...guest,
        email: "guest@example.com",
      });
    });
    expect(h.claim.mock.calls[1][0].data).toEqual(h.claim.mock.calls[0][0].data);
    expect(h.navigate).toHaveBeenCalledWith({
      to: "/checkout/success",
      search: { order_id: receipt.order_id, token: "verified-receipt-token" },
    });
  });
  it("starts a distinct selected variant with a new key after an uncertain earlier selection", async () => {
    const view = hook();
    h.claim.mockRejectedValueOnce(new TypeError("network lost"));
    await act(async () => {
      await view.result.current.claimFree(input);
    });
    await act(async () => {
      await view.result.current.claimFree({
        ...input,
        variantId: "different-variant",
      });
    });
    expect(h.claim.mock.calls[1][0].data.variant_id).toBe("different-variant");
    expect(h.claim.mock.calls[1][0].data.idempotency_key).not.toBe(
      h.claim.mock.calls[0][0].data.idempotency_key,
    );
  });
  it("discards a pending receipt after a batched A-B-A epoch change without a React render", async () => {
    let resolve!: (value: typeof receipt) => void;
    h.claim.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const view = hook();
    let pending: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    h.epoch += 2;
    let result: unknown;
    await act(async () => {
      resolve(receipt);
      result = await pending!;
    });
    expect(result).toBeNull();
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.success).not.toHaveBeenCalled();
  });
  it("discards a pending receipt after the product instance unmounts", async () => {
    let resolve!: (value: typeof receipt) => void;
    h.claim.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const view = hook();
    let pending: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    view.unmount();
    let result: unknown;
    await act(async () => {
      resolve(receipt);
      result = await pending!;
    });
    expect(result).toBeNull();
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.success).not.toHaveBeenCalled();
  });
  it("keeps a missing receipt uncertain and reuses the same key on retry", async () => {
    const view = hook();
    h.claim.mockResolvedValueOnce({});
    let result: unknown;
    await act(async () => {
      result = await view.result.current.claimFree(input);
    });
    expect(result).toMatchObject({
      status: "failed",
      message: expect.stringContaining("not confirmed"),
    });
    expect(h.navigate).not.toHaveBeenCalled();
    await act(async () => {
      await view.result.current.claimFree(input);
    });
    expect(h.claim.mock.calls[1][0].data.idempotency_key).toBe(
      h.claim.mock.calls[0][0].data.idempotency_key,
    );
  });
  it("fences the receipt reopen callback after the authenticated epoch changes", async () => {
    const view = hook();
    h.navigate.mockRejectedValueOnce(new Error("router unavailable"));
    await act(async () => {
      await view.result.current.claimFree(input);
    });
    const action = h.success.mock.calls[0][1].action;
    h.epoch += 2;
    await act(async () => {
      action.onClick();
    });
    expect(h.navigate).toHaveBeenCalledTimes(1);
  });
  it("handles repeated receipt-navigation rejection without an unhandled promise", async () => {
    const view = hook();
    h.navigate.mockRejectedValue(new Error("router unavailable"));
    await act(async () => {
      await view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(1));
    await act(async () => {
      h.success.mock.calls[0][1].action.onClick();
    });
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(2));
    expect(h.error).not.toHaveBeenCalled();
  });
  it("keeps a definite business refusal and allows a fresh corrected attempt", async () => {
    h.claim.mockRejectedValueOnce(new Error("OUT_OF_STOCK"));
    const view = hook();
    let result: unknown;
    await act(async () => {
      result = await view.result.current.claimFree(input);
    });
    expect(result).toEqual({
      status: "failed",
      message: "This free item is fully claimed.",
    });
    const first = h.claim.mock.calls[0][0].data.idempotency_key;
    await act(async () => {
      await view.result.current.claimFree(input);
    });
    expect(h.claim.mock.calls[1][0].data.idempotency_key).not.toBe(first);
  });
});
type ClaimEmissionOptions = { data: unknown; fetch?: typeof globalThis.fetch };
function delayClaimEmission(
  headers: () => HeadersInit,
  result: { order_id: string; guest_token: string | null } = receipt,
) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  h.claim.mockImplementationOnce(async (options: ClaimEmissionOptions) => {
    await gate;
    await (options.fetch ?? globalThis.fetch)("https://app.example.test/_serverFn/claim-free", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(options.data),
    });
    return result;
  });
  return release;
}
function currentClaimHeaders(): HeadersInit {
  return h.actorId ? { Authorization: "Bearer " + h.token } : {};
}

describe("free claim actual request emission", () => {
  it.each([
    ["A-to-B", false],
    ["A-to-B-to-A", true],
  ])(
    "does not emit a delayed claim after %s while authentication middleware awaits",
    async (_label, backToA) => {
      const release = delayClaimEmission(currentClaimHeaders);
      const view = hook();
      let pending!: ReturnType<typeof view.result.current.claimFree>;
      act(() => {
        pending = view.result.current.claimFree(input);
      });
      await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
      h.actorId = "account-b";
      h.epoch++;
      if (backToA) {
        h.actorId = "account-a";
        h.epoch++;
      }
      await act(async () => {
        release();
        expect(await pending).toBeNull();
      });
      expect(h.network).not.toHaveBeenCalled();
      expect(h.navigate).not.toHaveBeenCalled();
      expect(h.error).not.toHaveBeenCalled();
      expect(h.add).not.toHaveBeenCalled();
    },
  );

  it("emits a delayed signed-in claim with the refreshed same-account token", async () => {
    const release = delayClaimEmission(currentClaimHeaders);
    const view = hook();
    let pending!: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    const frozen = h.claim.mock.calls[0][0].data;
    h.token = "fixture-refreshed-session";
    await act(async () => {
      release();
      expect(await pending).toEqual({ status: "claimed", orderId: receipt.order_id });
    });
    expect(h.network).toHaveBeenCalledTimes(1);
    expect(new Headers(h.network.mock.calls[0][1].headers).get("authorization")).toBe(
      "Bearer fixture-refreshed-session",
    );
    expect(JSON.parse(h.network.mock.calls[0][1].body)).toEqual(frozen);
    expect(h.navigate).toHaveBeenCalledTimes(1);
    expect(h.add).not.toHaveBeenCalled();
  });

  it("refuses a stale signed-in header and preserves the exact attempt for a current-token retry", async () => {
    const oldToken = h.token;
    const release = delayClaimEmission(() => ({ Authorization: "Bearer " + oldToken }));
    const view = hook();
    let pending!: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    const frozen = h.claim.mock.calls[0][0].data;
    h.token = "fixture-refreshed-session";
    await act(async () => {
      release();
      expect(await pending).toMatchObject({
        status: "failed",
        message: expect.stringContaining("not confirmed"),
      });
    });
    expect(h.network).not.toHaveBeenCalled();
    const releaseRetry = delayClaimEmission(currentClaimHeaders);
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(2));
    await act(async () => {
      releaseRetry();
      await pending;
    });
    expect(h.claim.mock.calls[1][0].data).toEqual(frozen);
    expect(h.network).toHaveBeenCalledTimes(1);
    expect(h.navigate).toHaveBeenCalledTimes(1);
  });

  it("preserves a confirmed guest request without Authorization and opens its verified guest receipt", async () => {
    const view = hook();
    h.actorId = null;
    h.epoch++;
    view.rerender({ user: null });
    const release = delayClaimEmission(currentClaimHeaders, {
      ...receipt,
      guest_token: "fixture-guest-receipt",
    });
    let pending!: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree({ ...input, email: "guest@example.com" });
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    await act(async () => {
      release();
      expect(await pending).toEqual({ status: "claimed", orderId: receipt.order_id });
    });
    expect(h.network).toHaveBeenCalledTimes(1);
    expect(new Headers(h.network.mock.calls[0][1].headers).has("authorization")).toBe(false);
    expect(JSON.parse(h.network.mock.calls[0][1].body)).toEqual(h.claim.mock.calls[0][0].data);
    expect(h.navigate).toHaveBeenCalledWith({
      to: "/checkout/success",
      search: { order_id: receipt.order_id, token: "fixture-guest-receipt" },
    });
    expect(h.add).not.toHaveBeenCalled();
  });

  it("does not emit a frozen guest request after a later sign-in", async () => {
    const view = hook();
    h.actorId = null;
    h.epoch++;
    view.rerender({ user: null });
    const release = delayClaimEmission(currentClaimHeaders);
    let pending!: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree({ ...input, email: "guest@example.com" });
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    h.actorId = "account-b";
    h.epoch++;
    await act(async () => {
      release();
      expect(await pending).toBeNull();
    });
    expect(h.network).not.toHaveBeenCalled();
    expect(h.navigate).not.toHaveBeenCalled();
    expect(h.error).not.toHaveBeenCalled();
  });

  it("rejects an unexpected authenticated header while the captured holder remains a guest", async () => {
    const view = hook();
    h.actorId = null;
    h.epoch++;
    view.rerender({ user: null });
    const release = delayClaimEmission(() => ({ Authorization: "Bearer fixture-other-account" }));
    let pending!: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree({ ...input, email: "guest@example.com" });
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    await act(async () => {
      release();
      expect(await pending).toMatchObject({ status: "failed" });
    });
    expect(h.network).not.toHaveBeenCalled();
    expect(h.navigate).not.toHaveBeenCalled();
  });

  it("does not emit a delayed claim after its product view unmounts", async () => {
    const release = delayClaimEmission(currentClaimHeaders);
    const view = hook();
    let pending!: ReturnType<typeof view.result.current.claimFree>;
    act(() => {
      pending = view.result.current.claimFree(input);
    });
    await waitFor(() => expect(h.claim).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => {
      release();
      expect(await pending).toBeNull();
    });
    expect(h.network).not.toHaveBeenCalled();
    expect(h.navigate).not.toHaveBeenCalled();
  });
});

describe("free claim attempt payload", () => {
  it("normalizes identity data, freezes a detached payload and never persists private details", () => {
    const shipping = { city: " KL ", name: " Guest " };
    const first = prepareFreeClaimAttempt(
      null,
      "guest:a",
      { ...input, email: " GUEST@EXAMPLE.COM ", shipping },
      () => "opaque-one",
    ).attempt;
    shipping.city = "changed";
    expect(first.request.shipping).toEqual({ city: "KL", name: "Guest" });
    expect(first.request.email).toBe("guest@example.com");
    expect(Object.isFrozen(first.request)).toBe(true);
    expect(Object.isFrozen(first.request.shipping)).toBe(true);
    const retry = prepareFreeClaimAttempt(
      { ...first, confirmationPending: true },
      "guest:a",
      {
        ...input,
        email: "guest@example.com",
        shipping: { name: "Guest", city: "KL" },
      },
      () => "unused",
    );
    expect(retry.attempt.request.idempotency_key).toBe("opaque-one");
    const different = prepareFreeClaimAttempt(
      first,
      "guest:b",
      { ...input, email: "other@example.com" },
      () => "opaque-two",
    );
    expect(different.attempt.request.idempotency_key).toBe("opaque-two");
  });
});
