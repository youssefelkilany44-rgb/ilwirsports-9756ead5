/**
 * Tests for the guest HitPay webhook pipeline (handleGuestOrderPaid):
 *  - idempotency: re-invoking with the same idempotencyKey does not double-send
 *  - safe user linking: existing email → link, no takeover; no email → stealth create
 *  - resilience: email failures never throw (paid order must not be reversed)
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ---- Mocks --------------------------------------------------------------

const sendMock = vi.fn();
const listUsersMock = vi.fn();
const createUserMock = vi.fn();
const updateOrderMock = vi.fn();
const generateLinkMock = vi.fn();
const orderItemsMock = vi.fn();

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: {
      admin: {
        listUsers: (...a: any[]) => listUsersMock(...a),
        createUser: (...a: any[]) => createUserMock(...a),
        generateLink: (...a: any[]) => generateLinkMock(...a),
        getUserById: vi.fn(),
      },
    },
    from: (table: string) => {
      if (table === "order_items") {
        return {
          select: () => ({ eq: () => orderItemsMock() }),
        };
      }
      if (table === "orders") {
        return {
          update: (patch: any) => ({
            eq: (_col: string, _val: string) => updateOrderMock(patch),
          }),
        };
      }
      return { insert: vi.fn(), select: vi.fn(), update: vi.fn() };
    },
  },
}));

vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: (...a: any[]) => sendMock(...a),
}));

// ---- Fixture ------------------------------------------------------------

const args = {
  orderId: "00000000-0000-0000-0000-000000000001",
  guestEmail: "buyer@example.com",
  guestToken: "00000000-0000-0000-0000-000000000002",
  shippingName: "Buyer",
  totalCents: 12300,
  currency: "MYR",
};

beforeEach(() => {
  sendMock.mockReset();
  listUsersMock.mockReset();
  createUserMock.mockReset();
  updateOrderMock.mockReset();
  generateLinkMock.mockReset();
  orderItemsMock.mockReset();

  sendMock.mockResolvedValue({ sent: true });
  updateOrderMock.mockResolvedValue({ error: null });
  generateLinkMock.mockResolvedValue({
    data: { properties: { action_link: "https://ilwirsports.app/magic?token=x" } },
    error: null,
  });
  orderItemsMock.mockResolvedValue({ data: [{ product_title: "Kit", variant_label: null, quantity: 1 }] });
});

// ---- Tests --------------------------------------------------------------

describe("guest HitPay webhook pipeline", () => {
  it("safely links an existing account (no takeover) and never auto-logs in", async () => {
    listUsersMock.mockResolvedValueOnce({
      data: { users: [{ id: "existing-user-id", email: "buyer@example.com" }] },
      error: null,
    });
    const { handleGuestOrderPaid } = await import("@/lib/guest-account.server");
    await handleGuestOrderPaid(args);

    // Should NOT try to create a new user for an existing email.
    expect(createUserMock).not.toHaveBeenCalled();
    // Should link the order to the existing user_id.
    expect(updateOrderMock).toHaveBeenCalledWith(expect.objectContaining({ user_id: "existing-user-id" }));
    // Welcome email should indicate "hasExistingAccount" — never a password / auto-session.
    const welcome = sendMock.mock.calls.find((c) => c[0].templateName === "guest-welcome");
    expect(welcome?.[0].templateData.hasExistingAccount).toBe(true);
  });

  it("stealth-creates an account when no user exists for the email", async () => {
    listUsersMock.mockResolvedValue({ data: { users: [] }, error: null });
    createUserMock.mockResolvedValueOnce({
      data: { user: { id: "new-user-id", email: "buyer@example.com" } },
      error: null,
    });
    const { handleGuestOrderPaid } = await import("@/lib/guest-account.server");
    await handleGuestOrderPaid(args);
    expect(createUserMock).toHaveBeenCalledWith(
      expect.objectContaining({ email: "buyer@example.com", email_confirm: true }),
    );
    expect(updateOrderMock).toHaveBeenCalledWith(expect.objectContaining({ user_id: "new-user-id" }));
  });

  it("uses stable idempotency keys so retries do not double-send", async () => {
    listUsersMock.mockResolvedValue({ data: { users: [] }, error: null });
    createUserMock.mockResolvedValue({
      data: { user: { id: "new-user-id", email: "buyer@example.com" } },
      error: null,
    });
    const { handleGuestOrderPaid } = await import("@/lib/guest-account.server");
    await handleGuestOrderPaid(args);
    await handleGuestOrderPaid(args);
    const keys = sendMock.mock.calls.map((c) => c[0].idempotencyKey);
    // Same order id ⇒ same idempotency keys on both runs (email layer dedupes).
    const receipts = keys.filter((k: string) => k.startsWith("order-receipt:"));
    const welcomes = keys.filter((k: string) => k.startsWith("guest-welcome:"));
    expect(new Set(receipts).size).toBe(1);
    expect(new Set(welcomes).size).toBe(1);
  });

  it("does NOT throw when email delivery fails — paid order must survive", async () => {
    listUsersMock.mockResolvedValue({ data: { users: [] }, error: null });
    createUserMock.mockResolvedValue({
      data: { user: { id: "new-user-id", email: "buyer@example.com" } },
      error: null,
    });
    sendMock.mockRejectedValue(new Error("SMTP down"));
    const { handleGuestOrderPaid } = await import("@/lib/guest-account.server");
    await expect(handleGuestOrderPaid(args)).resolves.toBeUndefined();
  });
});
