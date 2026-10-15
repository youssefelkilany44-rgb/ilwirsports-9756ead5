import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OrderReceipt from "@/lib/email-templates/order-receipt";

const state = vi.hoisted(() => ({
  order: {} as any, reads: [] as any[], roles: ["admin"], orderError: null as any,
  sendEmail: vi.fn(), audit: vi.fn(), getUser: vi.fn(),
  createUser: vi.fn(), generateLink: vi.fn(), listUsers: vi.fn(), now: 1_800_000_000_000,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (value: any) => value;
    const chain: any = {
      middleware: () => chain,
      inputValidator: (fn: any) => { validate = fn; return chain; },
      handler: (fn: any) => (input: any) => {
        if (!input.context?.userId) throw new Error("Unauthorized");
        return fn({ ...input, data: validate(input.data) });
      },
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/email/send.server", () => ({ sendTransactionalEmailServer: state.sendEmail }));
vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: state.audit }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { getUserById: state.getUser, createUser: state.createUser,
      generateLink: state.generateLink, listUsers: state.listUsers } },
    from: (table: string) => {
      if (!["orders", "order_items", "user_roles"].includes(table)) throw new Error(`Unexpected table ${table}`);
      const read = { table, columns: "", filters: [] as any[] };
      state.reads.push(read);
      const answer = () => {
        if (table === "user_roles") return { data: read.filters.some(([key, value]) => key === "user_id" && value === "staff")
          ? state.roles.map((role) => ({ role })) : [], error: null };
        if (table === "order_items") return { data: read.filters.some(([key, value]) => key === "order_id" && value === state.order.id)
          ? [{ variant_id: "variant", variant: { products: { product_kind: "digital_download" } } }] : [], error: null };
        const matches = read.filters.every(([key, value]) => state.order[key] === value);
        return { data: matches ? Object.fromEntries(read.columns.split(",").map((key) => [key.trim(), state.order[key.trim()]])) : null,
          error: state.orderError };
      };
      const builder: any = {
        select: (columns: string) => { read.columns = columns; return builder; },
        eq: (key: string, value: any) => { read.filters.push([key, value]); return builder; },
        maybeSingle: async () => answer(),
        then: (resolve: any, reject: any) => Promise.resolve(answer()).then(resolve, reject),
      };
      return builder;
    },
  },
}));

import { resendOrderReceiptAdmin } from "@/lib/admin.functions";
const ORDER_ID = "a099bd6d-0000-4000-8000-000000000001";
const TOKEN = "11111111-2222-4333-8444-555555555555";
const invoke = (orderId = ORDER_ID) => (resendOrderReceiptAdmin as any)({
  data: { orderId }, context: { supabase: {}, userId: "staff" },
});
const sent = () => state.sendEmail.mock.calls[0][0];
const html = () => renderToStaticMarkup(React.createElement(OrderReceipt, sent().templateData));

beforeEach(() => {
  state.now = 1_800_000_000_000;
  vi.spyOn(Date, "now").mockImplementation(() => state.now);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("PUBLIC_APP_ORIGIN", "https://ilwirsports.app");
  state.order = { id: ORDER_ID, user_id: null, guest_email: "guest@example.com", shipping_name: "Fixture",
    total_cents: 0, currency: "MYR", payment_mode: "free", commerce_quote: null,
    guest_token: TOKEN, guest_expires_at: new Date(state.now + 60_000).toISOString() };
  state.reads = []; state.roles = ["admin"]; state.orderError = null;
  state.sendEmail.mockReset().mockResolvedValue({ sent: true, messageId: "fixture-message" });
  state.audit.mockReset().mockResolvedValue(undefined);
  state.getUser.mockReset().mockResolvedValue({ data: { user: { email: "member@example.com" } }, error: null });
  state.createUser.mockReset(); state.generateLink.mockReset(); state.listUsers.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("resendOrderReceiptAdmin real handler, staff authority and projected order boundaries", () => {
  it("sends the existing live UUID receipt capability for a free guest without leaking it into result/audit/logs", async () => {
    const result = await invoke();
    expect(sent().templateData.magicLink).toBe(`https://ilwirsports.app/checkout/success?order_id=${ORDER_ID}&token=${TOKEN}`);
    expect(sent().templateData).toMatchObject({ accountCreated: false, isGuest: true, hasDigitalItems: true, needsShipping: false });
    expect(html()).toContain("Open your receipt to download");
    expect(result).toEqual({ sent: true, messageId: "fixture-message" });
    expect(JSON.stringify(result)).not.toContain(TOKEN);
    expect(JSON.stringify(state.audit.mock.calls)).not.toContain(TOKEN);
    for (const log of [console.log, console.warn, console.error]) expect(JSON.stringify(vi.mocked(log).mock.calls)).not.toContain(TOKEN);
    expect(state.createUser).not.toHaveBeenCalled();
    expect(state.generateLink).not.toHaveBeenCalled();
    expect(state.listUsers).not.toHaveBeenCalled();
    expect(state.reads[0]).toMatchObject({ table: "user_roles", filters: [["user_id", "staff"]] });
    expect(state.reads[1].filters).toEqual([["id", ORDER_ID]]);
  });

  it.each([
    ["expired", TOKEN, -1000], ["expiry boundary", TOKEN, 0], ["missing token", null, 60_000],
    ["empty token", "", 60_000], ["malformed token", "not-a-uuid", 60_000],
    ["whitespace token", ` ${TOKEN} `, 60_000], ["missing expiry", TOKEN, null],
    ["invalid expiry", TOKEN, "not-a-date"],
  ])("keeps the truthful no-link fallback for %s", async (_label, token, expiry) => {
    state.order.guest_token = token;
    state.order.guest_expires_at = typeof expiry === "number" ? new Date(state.now + expiry).toISOString() : expiry;
    await invoke();
    expect(sent().templateData.magicLink).toBeUndefined();
    expect(sent().templateData.accountCreated).toBe(false);
    expect(html()).toContain("does not include a secure receipt link");
    expect(html()).not.toContain("Open your receipt to download");
    expect(state.createUser).not.toHaveBeenCalled();
    expect(state.generateLink).not.toHaveBeenCalled();
  });

  it.each(["https://id-preview--fixture.example", "http://localhost:3000"])("uses the existing canonical fallback for rejected origin %s", async (origin) => {
    vi.stubEnv("PUBLIC_APP_ORIGIN", origin);
    await invoke();
    expect(sent().templateData.magicLink).toBe(`https://ilwirsports.app/checkout/success?order_id=${ORDER_ID}&token=${TOKEN}`);
  });

  it("keeps a fresh resend key for every requested resend without rotating token or creating accounts", async () => {
    await invoke(); state.now += 1; await invoke();
    const sends = state.sendEmail.mock.calls.map(([args]) => args);
    expect(sends[0].idempotencyKey).toBe(`order-receipt:admin-resend:${ORDER_ID}:1800000000000`);
    expect(sends[1].idempotencyKey).toBe(`order-receipt:admin-resend:${ORDER_ID}:1800000000001`);
    expect(sends[0].templateData.magicLink).toBe(sends[1].templateData.magicLink);
    expect(state.order.guest_token).toBe(TOKEN);
    expect(state.createUser).not.toHaveBeenCalled(); expect(state.generateLink).not.toHaveBeenCalled();
  });

  it.each([[null, "live"], ["member", "free"], ["member", "live"]])("does not add a free guest receipt capability to user %s mode %s", async (userId, mode) => {
    state.order.user_id = userId; state.order.payment_mode = mode;
    if (userId) state.order.guest_email = null;
    await invoke();
    expect(sent().templateData.magicLink).toBeUndefined();
    expect(sent().templateData.accountCreated).toBe(true);
    expect(sent().templateData.isGuest).toBe(!userId);
    expect(sent().recipientEmail).toBe(userId ? "member@example.com" : "guest@example.com");
    expect(state.createUser).not.toHaveBeenCalled(); expect(state.generateLink).not.toHaveBeenCalled();
  });

  it.each([[[]], [["moderator"]]])("denies unauthorized roles %j before any order/email/audit access", async (roles) => {
    state.roles = roles;
    await expect(invoke()).rejects.toThrow("Staff access required");
    expect(state.reads.map((read) => read.table)).toEqual(["user_roles"]);
    expect(state.sendEmail).not.toHaveBeenCalled(); expect(state.audit).not.toHaveBeenCalled();
  });

  it("denies missing authentication before staff or order reads", () => {
    expect(() => (resendOrderReceiptAdmin as any)({ data: { orderId: ORDER_ID }, context: {} })).toThrow("Unauthorized");
    expect(state.reads).toEqual([]); expect(state.sendEmail).not.toHaveBeenCalled();
  });

  it.each(["read-error", "missing-order"])("does not send for %s", async (reason) => {
    if (reason === "read-error") state.orderError = { message: "order read denied" };
    await expect(invoke(reason === "missing-order" ? "99999999-2222-4333-8444-555555555555" : ORDER_ID)).rejects.toThrow();
    expect(state.sendEmail).not.toHaveBeenCalled(); expect(state.audit).not.toHaveBeenCalled();
  });
});
