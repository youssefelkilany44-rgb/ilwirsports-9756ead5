// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import {
  freeRewardReceiptReadSchema,
  freeRewardReceiptSchema,
} from "@/lib/store/free-reward-receipt";
import {
  FREE_REWARD_RECEIPT_TIMEOUT_MS,
  readMyFreeRewardReceipt,
  type FreeRewardReceiptRpcClient,
} from "@/lib/store/free-reward-receipt.server";

const grantId = "11111111-1111-4111-8111-111111111111";
const orderId = "22222222-2222-4222-8222-222222222222";
const otherOrder = "33333333-3333-4333-8333-333333333333";
const receipt = {
  state: "grant",
  status: "available",
  grant_id: grantId,
  source_claim_id: "44444444-4444-4444-8444-444444444444",
  source_order_id: orderId,
  source_product_id: "55555555-5555-4555-8555-555555555555",
  issued_at: "2026-11-25T01:00:00.123456+00:00",
  expires_at: "2026-12-25T01:00:00.123456+00:00",
  percent: 10,
  code: `IFR-${grantId.replace(/-/g, "").toUpperCase()}`,
  currency: "MYR",
  policy_revision: "66666666-6666-4666-8666-666666666666",
  claim_order_id: null,
  claim_relation: "not_requested",
  cart_eligibility: "not_evaluated",
};
const unavailable = { state: "unavailable", cart_eligibility: "not_evaluated" };
function receiptClient(
  rpc: ReturnType<typeof vi.fn>,
  signals: AbortSignal[] = [],
): FreeRewardReceiptRpcClient {
  return {
    rpc: (name, args) => ({
      abortSignal: (signal) => {
        signals.push(signal);
        return rpc(name, args);
      },
    }),
  };
}
afterEach(() => vi.useRealTimers());

describe("own-account issued reward receipt", () => {
  it("has no account override and rejects private or quote-only fields", () => {
    expect(freeRewardReceiptReadSchema.parse({})).toEqual({});
    expect(
      freeRewardReceiptReadSchema.parse({ claim_order_id: "ABCDEF00-1111-4111-8111-111111111111" }),
    ).toEqual({ claim_order_id: "abcdef00-1111-4111-8111-111111111111" });
    for (const extra of [
      { user_id: grantId },
      { actor: grantId },
      { cart: [] },
      { claim_order_id: "wrong" },
    ]) {
      expect(freeRewardReceiptReadSchema.safeParse(extra).success).toBe(false);
    }
    expect(freeRewardReceiptSchema.safeParse(receipt).success).toBe(true);
    for (const extra of [
      { issued_targets: [] },
      { cost_evidence: "private" },
      { issued_scope: {} },
      { amount_cents: 100 },
      { cart_eligibility: "eligible" },
      { user_id: grantId },
    ]) {
      expect(freeRewardReceiptSchema.safeParse({ ...receipt, ...extra }).success).toBe(false);
    }
  });

  it("calls only the authenticated receipt RPC, with order context and no actor", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { ...receipt, claim_order_id: orderId, claim_relation: "source_claim" },
      error: null,
    });
    const result = await readMyFreeRewardReceipt(receiptClient(rpc), { claim_order_id: orderId });
    expect(result).toMatchObject({
      state: "grant",
      claim_relation: "source_claim",
      cart_eligibility: "not_evaluated",
    });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("commerce_my_free_reward_receipt_v1", {
      p_claim_order_id: orderId,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toMatch(/p_user|actor|p_lines|p_currency/);
  });

  it("preserves genuine absence, other-claim relation and offset receipt times", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: { state: "none", claim_order_id: null, cart_eligibility: "not_evaluated" },
      error: null,
    });
    expect(await readMyFreeRewardReceipt(receiptClient(rpc))).toEqual({
      state: "none",
      claim_order_id: null,
      cart_eligibility: "not_evaluated",
    });
    rpc.mockResolvedValueOnce({
      data: { ...receipt, claim_order_id: otherOrder, claim_relation: "other_claim" },
      error: null,
    });
    expect(
      await readMyFreeRewardReceipt(receiptClient(rpc), { claim_order_id: otherOrder }),
    ).toMatchObject({
      state: "grant",
      source_order_id: orderId,
      claim_order_id: otherOrder,
      claim_relation: "other_claim",
      issued_at: receipt.issued_at,
      expires_at: receipt.expires_at,
    });
  });

  it("rejects false source relations, wrong context, mismatched code and invalid lifetime", async () => {
    const rpc = vi.fn();
    for (const bad of [
      { ...receipt, claim_relation: "source_claim", claim_order_id: otherOrder },
      { ...receipt, claim_relation: "other_claim", claim_order_id: orderId },
      { ...receipt, claim_relation: "not_requested", claim_order_id: orderId },
      { ...receipt, code: "IFR-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" },
      { ...receipt, expires_at: receipt.issued_at },
      { ...receipt, claim_relation: "source_claim", claim_order_id: orderId },
    ]) {
      rpc.mockResolvedValueOnce({ data: bad, error: null });
      expect(await readMyFreeRewardReceipt(receiptClient(rpc))).toEqual(unavailable);
    }
    await expect(readMyFreeRewardReceipt(receiptClient(rpc), { user_id: grantId })).rejects.toThrow(
      "FREE_REWARD_RECEIPT_INVALID_REQUEST",
    );
    expect(rpc).toHaveBeenCalledTimes(6);
  });

  it("does not turn missing SQL, errors, rejection or malformed data into none", async () => {
    const rpc = vi.fn();
    for (const response of [
      { data: null, error: { code: "PGRST202", message: "private migration detail" } },
      { data: null, error: null },
      { data: 12345, error: null },
      { data: { ...receipt, approved_cost: "private" }, error: null },
    ]) {
      rpc.mockResolvedValueOnce(response);
      expect(await readMyFreeRewardReceipt(receiptClient(rpc))).toEqual(unavailable);
    }
    rpc.mockRejectedValueOnce(new Error("private transport detail"));
    const failed = await readMyFreeRewardReceipt(receiptClient(rpc));
    expect(failed).toEqual(unavailable);
    expect(JSON.stringify(failed)).not.toContain("private");
  });

  it("bounds an optional hanging read and ignores its late result", async () => {
    vi.useFakeTimers();
    let resolve!: (value: { data: unknown; error: unknown }) => void;
    const rpc = vi.fn().mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const signals: AbortSignal[] = [];
    const pending = readMyFreeRewardReceipt(receiptClient(rpc, signals));
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(FREE_REWARD_RECEIPT_TIMEOUT_MS);
    expect(await pending).toEqual(unavailable);
    expect(signals[0].aborted).toBe(true);
    resolve({ data: receipt, error: null });
    await Promise.resolve();
    expect(await pending).toEqual(unavailable);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels the real Supabase/PostgREST fetch and handles its late abort rejection", async () => {
    vi.useFakeTimers();
    let requestSignal: AbortSignal | null | undefined;
    let lateResponse!: (value: Response) => void;
    const observedAbort = vi.fn();
    const fetcher = vi.fn<typeof fetch>((_input, init) => {
      requestSignal = init?.signal;
      return new Promise<Response>((resolve, reject) => {
        lateResponse = resolve;
        requestSignal?.addEventListener(
          "abort",
          () => {
            observedAbort();
            reject(new DOMException("The operation was aborted.", "AbortError"));
          },
          { once: true },
        );
      });
    });
    const sb = createClient("https://receipt.invalid", "local-test-only", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetcher, headers: { Authorization: "Bearer local-user-fixture" } },
    });
    const pending = readMyFreeRewardReceipt(sb as unknown as FreeRewardReceiptRpcClient);
    // Drain the SDK's auth/header microtasks before advancing the deadline.
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0];
    expect(String(url)).toBe(
      "https://receipt.invalid/rest/v1/rpc/commerce_my_free_reward_receipt_v1",
    );
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ p_claim_order_id: null });
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer local-user-fixture");
    expect(requestSignal).toBeInstanceOf(AbortSignal);
    expect(requestSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(FREE_REWARD_RECEIPT_TIMEOUT_MS);
    expect(await pending).toEqual(unavailable);
    expect(requestSignal?.aborted).toBe(true);
    expect(observedAbort).toHaveBeenCalledTimes(1);
    lateResponse(
      new Response(JSON.stringify(receipt), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await Promise.resolve();
    expect(await pending).toEqual(unavailable);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("R103 optional reward subsystem", () => {
  it("distinguishes proven absence from a failed receipt read", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    const proof = vi.fn().mockResolvedValue(true);
    expect(await readMyFreeRewardReceipt(receiptClient(rpc), {}, proof)).toEqual({
      state: "none", claim_order_id: null, cart_eligibility: "not_evaluated"
    });
    proof.mockResolvedValue(false);
    expect(await readMyFreeRewardReceipt(receiptClient(rpc), {}, proof)).toEqual(unavailable);
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    proof.mockClear();
    expect(await readMyFreeRewardReceipt(receiptClient(rpc), {}, proof)).toEqual(unavailable);
    expect(proof).not.toHaveBeenCalled();
  });
});
