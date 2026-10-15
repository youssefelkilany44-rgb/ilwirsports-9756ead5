/**
 * Phase E Task 3 — the GUEST receipt needs the same fulfilment truth as the
 * signed-in one.
 *
 * A guest free claim lands on /checkout/success?order_id=…&token=…, which reads
 * the order through `getOrderByToken`, not `getOrderReceiptStatus`. A free claim
 * writes no `commerce_quote`, so unless this read also carries the derived
 * `fulfilment_lines`, the guest view keeps the legacy parcel default for a PDF —
 * the exact half-fix Task 1 already had to repair once.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  order: null as any,
  reads: [] as any[],
  readError: null as any,
  fulfilmentLines: vi.fn(),
  listUsers: vi.fn(), createUser: vi.fn(), generateLink: vi.fn(), sendEmail: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => {
        validate = fn;
        return chain;
      },
      handler: (fn: any) => (input: any) => fn({ ...input, data: validate(input?.data) }),
    };
    return chain;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/lib/rate-limit.server", () => ({ checkRateLimit: () => ({ ok: true }) }));
vi.mock("@/lib/store/order-fulfilment.server", () => ({
  orderFulfilmentLinesById: mocks.fulfilmentLines,
}));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: mocks.sendEmail }));
vi.mock("@/lib/error-reporter.server", () => ({ reportServerError: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { listUsers: mocks.listUsers, createUser: mocks.createUser, generateLink: mocks.generateLink } },
    from: (table: string) => {
      if (!["orders", "payments", "email_send_log"].includes(table)) throw new Error(`Unexpected table ${table}`);
      const read = { table, columns: "", filters: [] as any[] };
      mocks.reads.push(read);
      const builder: any = {
        select: (columns: string) => { read.columns = columns; return builder; },
        eq: (key: string, value: any) => { read.filters.push([key, value]); return builder; },
        gte: () => builder,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => {
          const matches = table === "orders" && mocks.order && read.filters.every(([key, value]) => mocks.order[key] === value);
          const fields = read.columns.split(/,(?![^()]*\))/).map((field) => field.trim().split("(")[0]);
          return { data: matches ? Object.fromEntries(fields.map((field) => [field, mocks.order[field]])) : null, error: mocks.readError };
        },
      };
      return builder;
    },
  },
}));

import { getOrderByToken, resendGuestSignInLink } from "@/lib/guest-checkout.functions";

const ORDER_ID = "a099bd6d-0000-4000-8000-000000000001";
const TOKEN = "11111111-2222-4333-8444-555555555555";
const DOWNLOAD_LINES = [{ product_kind: "digital_download", delivery_method: null }];

beforeEach(() => {
  mocks.order = { id: ORDER_ID, status: "paid", commerce_quote: null, guest_token: TOKEN,
    guest_email: "guest@example.com", user_id: null, payment_mode: "free", guest_expires_at: null };
  mocks.reads = []; mocks.readError = null;
  mocks.listUsers.mockReset().mockResolvedValue({ data: { users: [] }, error: null });
  mocks.createUser.mockReset(); mocks.generateLink.mockReset(); mocks.sendEmail.mockReset();
  mocks.fulfilmentLines.mockReset();
  mocks.fulfilmentLines.mockResolvedValue(DOWNLOAD_LINES);
});

describe("getOrderByToken — fulfilment truth for the guest receipt", () => {
  it("returns the derived fulfilment lines for a token-verified order with no quote", async () => {
    const res: any = await (getOrderByToken as any)({ data: { order_id: ORDER_ID, token: TOKEN } });
    expect(res.fulfilment_lines).toEqual(DOWNLOAD_LINES);
    expect(mocks.fulfilmentLines).toHaveBeenCalledWith(ORDER_ID);
  });

  it("never reads fulfilment for a token that does not match an order (negative control)", async () => {
    mocks.order = null;
    await expect(
      (getOrderByToken as any)({ data: { order_id: ORDER_ID, token: TOKEN } }),
    ).rejects.toThrow(/Order not found/);
    expect(mocks.fulfilmentLines).not.toHaveBeenCalled();
  });

  it.each([null, "private-account-id"])("returns only the derived accountLinked signal for user_id %s", async (userId) => {
    mocks.order.user_id = userId;
    const res: any = await (getOrderByToken as any)({ data: { order_id: ORDER_ID, token: TOKEN } });
    expect(res.accountLinked).toBe(userId !== null);
    expect(res).not.toHaveProperty("user_id");
    expect(res).not.toHaveProperty("guest_token");
    expect(JSON.stringify(res)).not.toContain("private-account-id");
    expect(mocks.reads[0].filters).toEqual([["id", ORDER_ID], ["guest_token", TOKEN]]);
  });

  it.each(["wrong-token", "expired", "read-error"])("denies %s before downstream reads", async (reason) => {
    if (reason === "expired") mocks.order.guest_expires_at = new Date(Date.now() - 1000).toISOString();
    if (reason === "read-error") mocks.readError = { message: "read refused" };
    const token = reason === "wrong-token" ? "99999999-2222-4333-8444-555555555555" : TOKEN;
    await expect((getOrderByToken as any)({ data: { order_id: ORDER_ID, token } })).rejects.toThrow();
    expect(mocks.fulfilmentLines).not.toHaveBeenCalled();
    expect(mocks.reads.map((read) => read.table)).toEqual(["orders"]);
  });

  it("resendGuestSignInLink executes the real account guard without creating an account for a free claim", async () => {
    await expect((resendGuestSignInLink as any)({ data: { order_id: ORDER_ID, token: TOKEN } }))
      .rejects.toThrow("Unable to send a sign-in link");
    expect(mocks.listUsers).toHaveBeenCalledOnce();
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.generateLink).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it("also refuses free-claim resend when the email has an existing but unlinked account", async () => {
    mocks.listUsers.mockResolvedValue({ data: { users: [{ id: "existing", email: "guest@example.com" }] }, error: null });
    await expect((resendGuestSignInLink as any)({ data: { order_id: ORDER_ID, token: TOKEN } }))
      .rejects.toThrow("Unable to send a sign-in link");
    expect(mocks.createUser).not.toHaveBeenCalled();
    expect(mocks.generateLink).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
