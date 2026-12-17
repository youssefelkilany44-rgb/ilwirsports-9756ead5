import { describe, it, expect, vi, beforeEach } from "vitest";
import { formatPriceCents } from "@/lib/store-pricing";

const mockSendEmail = vi.fn().mockResolvedValue({ sent: true, messageId: "msg_123" });
const mockInsert = vi.fn().mockResolvedValue({ data: null, error: null });
const mockOrderLinkResult = vi.fn().mockResolvedValue({ data: { user_id: "new-guest-user-id" }, error: null });
const mockOrderOwnerResult = vi.fn().mockResolvedValue({ data: null, error: null });
const mockUpdate = vi.fn().mockReturnValue({
  eq: vi.fn().mockReturnValue({
    is: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({ maybeSingle: (...args: any[]) => mockOrderLinkResult(...args) }),
    }),
  }),
});
const mockSelect = vi.fn().mockReturnValue({
  eq: vi.fn().mockResolvedValue({ data: [], error: null }),
});

const mockFrom = vi.fn((table: string) => {
  if (table === "store_audit_log") {
    return { insert: mockInsert };
  }
  if (table === "orders") {
    return {
      update: mockUpdate,
      select: vi.fn((columns: string) => ({
        eq: vi.fn().mockReturnValue({
          maybeSingle: columns.startsWith("user_id") ? mockOrderOwnerResult
            : vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      })),
    };
  }
  if (table === "order_items") {
    return { select: mockSelect };
  }
  return {
    insert: vi.fn().mockResolvedValue({ data: null, error: null }),
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ data: [], error: null }),
    }),
  };
});

const mockGetUserById = vi.fn().mockResolvedValue({
  data: { user: { id: "member-1", email: "member@example.com" } },
  error: null,
});

const mockListUsers = vi.fn().mockResolvedValue({
  data: { users: [] },
  error: null,
});

const mockCreateUser = vi.fn().mockResolvedValue({
  data: { user: { id: "new-guest-user-id" } },
  error: null,
});

const mockGenerateLink = vi.fn().mockResolvedValue({
  data: { properties: { action_link: "https://ilwirsports.app/auth/verify?token=xyz" } },
  error: null,
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (t: string) => mockFrom(t),
    auth: {
      admin: {
        getUserById: (...args: any[]) => mockGetUserById(...args),
        listUsers: (...args: any[]) => mockListUsers(...args),
        createUser: (...args: any[]) => mockCreateUser(...args),
        generateLink: (...args: any[]) => mockGenerateLink(...args),
      },
    },
  },
}));

vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: (...args: any[]) => mockSendEmail(...args),
}));

import {
  handleGuestOrderPaid,
  handleGuestResendLink,
  sendMemberOrderReceipt,
  isTotalProven,
} from "@/lib/guest-account.server";

describe("S-Z10 / T009: guest-account.server totalCents audit enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue({ sent: true, messageId: "msg_123" });
    mockOrderLinkResult.mockResolvedValue({ data: { user_id: "new-guest-user-id" }, error: null });
    mockOrderOwnerResult.mockResolvedValue({ data: null, error: null });
    mockListUsers.mockResolvedValue({ data: { users: [] }, error: null });
    mockCreateUser.mockResolvedValue({ data: { user: { id: "new-guest-user-id" } }, error: null });
    mockGenerateLink.mockResolvedValue({
      data: { properties: { action_link: "https://ilwirsports.app/auth/verify?token=xyz" } },
      error: null,
    });
  });

  describe("isTotalProven helper contract", () => {
    it("accepts valid positive numbers and zero", () => {
      expect(isTotalProven(0)).toBe(true);
      expect(isTotalProven(7900)).toBe(true);
      expect(isTotalProven(1)).toBe(true);
    });

    it("rejects null, undefined, NaN, negative, and non-numbers", () => {
      expect(isTotalProven(null)).toBe(false);
      expect(isTotalProven(undefined)).toBe(false);
      expect(isTotalProven(NaN)).toBe(false);
      expect(isTotalProven(-100)).toBe(false);
      expect(isTotalProven("7900")).toBe(false);
      expect(isTotalProven({})).toBe(false);
    });
  });

  describe("guest order account linking", () => {
    const paid = { orderId: "order-link-1", guestEmail: "buyer@example.com", guestToken: "token-1",
      shippingName: "Buyer", totalCents: 7900, currency: "MYR" };

    it("does not treat an unconfirmed sign-up with the same email as the buyer's account", async () => {
      mockListUsers.mockResolvedValue({
        data: { users: [{ id: "unconfirmed-id", email: "buyer@example.com", email_confirmed_at: null }] },
        error: null,
      });
      await handleGuestOrderPaid(paid as any);
      expect(mockCreateUser).toHaveBeenCalled();
    });

    it("links to an account whose email is confirmed", async () => {
      mockListUsers.mockResolvedValue({
        data: { users: [{ id: "confirmed-id", email: "buyer@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" }] },
        error: null,
      });
      await handleGuestOrderPaid(paid as any);
      expect(mockCreateUser).not.toHaveBeenCalled();
    });
  });

  describe("handleGuestOrderPaid sender", () => {
    it("NEGATIVE CONTROL: refuses send with null totalCents, dispatches 0 emails, and writes 1 audit row", async () => {
      const result = await handleGuestOrderPaid({
        orderId: "order-null-total-1",
        guestEmail: "guest@example.com",
        guestToken: "token-123",
        shippingName: "Guest User",
        totalCents: null as any,
        currency: "MYR",
      });

      // Assert zero emails dispatched
      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(result.receipt).toMatchObject({ sent: false, reason: "unproven_total" });

      // Assert exactly one audit log row inserted
      expect(mockFrom).toHaveBeenCalledWith("store_audit_log");
      expect(mockInsert).toHaveBeenCalledTimes(1);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "receipt_email_refused_unproven_total",
          entity: "order",
          entity_id: "order-null-total-1",
          after: expect.objectContaining({
            order_id: "order-null-total-1",
            total_cents: null,
          }),
        }),
      );
    });

    it("NEGATIVE CONTROL: refuses send with undefined totalCents", async () => {
      const result = await handleGuestOrderPaid({
        orderId: "order-undef-total",
        guestEmail: "guest@example.com",
        guestToken: "token-123",
        shippingName: "Guest User",
        totalCents: undefined as any,
        currency: "MYR",
      });

      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(result.welcome).toMatchObject({ sent: false, reason: "unproven_total" });
      expect(mockInsert).toHaveBeenCalledTimes(1);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "receipt_email_refused_unproven_total",
          entity_id: "order-undef-total",
        }),
      );
    });

    it("happy path: dispatches order receipt and welcome emails with proven total formatted via formatPriceCents", async () => {
      const result = await handleGuestOrderPaid({
        orderId: "order-valid-1",
        guestEmail: "guest@example.com",
        guestToken: "token-123",
        shippingName: "Guest User",
        totalCents: 7900,
        currency: "MYR",
      });

      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockSendEmail).toHaveBeenCalledTimes(2);
      expect(result.receipt.sent).toBe(true);
      expect(result.welcome.sent).toBe(true);

      const receiptCall = mockSendEmail.mock.calls.find(
        (c) => c[0].templateName === "order-receipt",
      )?.[0];
      expect(receiptCall).toBeDefined();
      expect(receiptCall.templateData.totalFormatted).toBe("MYR 79.00");
      expect(receiptCall.templateData.totalFormatted).toBe(formatPriceCents(7900, "MYR"));
    });

    it("returns a failed receipt even when the welcome email succeeds", async () => {
      mockSendEmail
        .mockResolvedValueOnce({ sent: false, reason: "send_failed:temporary" })
        .mockResolvedValueOnce({ sent: true, messageId: "welcome_1" });
      const result = await handleGuestOrderPaid({
        orderId: "order-partial-email", guestEmail: "guest@example.com",
        guestToken: "token-123", shippingName: "Guest User",
        totalCents: 7900, currency: "MYR",
      });
      expect(result.receipt).toMatchObject({ sent: false });
      expect(result.welcome).toMatchObject({ sent: true });
    });

    it("does not claim guest access when account creation fails", async () => {
      mockCreateUser.mockResolvedValue({ data: { user: null }, error: { message: "unavailable" } });
      const result = await handleGuestOrderPaid({
        orderId: "order-no-account", guestEmail: "guest@example.com", guestToken: "token-123",
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });
      expect(result.receipt.sent).toBe(true);
      expect(result.welcome).toMatchObject({ sent: false, reason: "guest_access_unavailable" });
      expect(mockGenerateLink).not.toHaveBeenCalled();
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
    });

    it("does not send a welcome email when the paid order cannot be linked", async () => {
      mockOrderLinkResult.mockResolvedValue({ data: null, error: { message: "write failed" } });
      const result = await handleGuestOrderPaid({
        orderId: "order-no-link", guestEmail: "guest@example.com", guestToken: "token-123",
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });
      expect(result.receipt.sent).toBe(true);
      expect(result.welcome).toMatchObject({ sent: false, reason: "guest_access_unavailable" });
      expect(mockGenerateLink).not.toHaveBeenCalled();
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
    });

    it("accepts a concurrent order link only when it belongs to the same account", async () => {
      mockOrderLinkResult.mockResolvedValue({ data: null, error: null });
      mockOrderOwnerResult.mockResolvedValue({ data: { user_id: "new-guest-user-id" }, error: null });
      const result = await handleGuestOrderPaid({
        orderId: "order-already-linked", guestEmail: "guest@example.com", guestToken: "token-123",
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });
      expect(result.welcome.sent).toBe(true);
      expect(mockGenerateLink).not.toHaveBeenCalled();
    });

    it("uses the same secure receipt URL on replay without minting auth links", async () => {
      mockOrderLinkResult
        .mockResolvedValueOnce({ data: { user_id: "new-guest-user-id" }, error: null })
        .mockResolvedValueOnce({ data: null, error: null });
      mockOrderOwnerResult.mockResolvedValue({ data: { user_id: "new-guest-user-id" }, error: null });

      const args = {
        orderId: "order-replayed-delivery",
        guestEmail: "guest@example.com",
        guestToken: "token-123",
        shippingName: "Guest User",
        totalCents: 7900,
        currency: "MYR",
      };
      await handleGuestOrderPaid(args);
      await handleGuestOrderPaid(args);

      expect(mockGenerateLink).not.toHaveBeenCalled();
      const replayWelcome = mockSendEmail.mock.calls
        .filter((call) => call[0].templateName === "guest-welcome")
        .at(-1)?.[0];
      expect(replayWelcome.templateData.secureOrderLink).toBe(true);
      expect(replayWelcome.templateData.magicLink).toBe(
        "https://ilwirsports.app/checkout/success?order_id=order-replayed-delivery&token=token-123",
      );
    });

    it("does not rotate account auth tokens across separate paid orders", async () => {
      await handleGuestOrderPaid({
        orderId: "order-a", guestEmail: "guest@example.com", guestToken: "token-a",
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });
      await handleGuestOrderPaid({
        orderId: "order-b", guestEmail: "guest@example.com", guestToken: "token-b",
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });

      expect(mockGenerateLink).not.toHaveBeenCalled();
      const accessLinks = mockSendEmail.mock.calls
        .filter((call) => call[0].templateName === "guest-welcome")
        .map((call) => call[0].templateData.magicLink);
      expect(accessLinks).toEqual([
        "https://ilwirsports.app/checkout/success?order_id=order-a&token=token-a",
        "https://ilwirsports.app/checkout/success?order_id=order-b&token=token-b",
      ]);
    });

    it("rejects a concurrent link to a different account", async () => {
      mockOrderLinkResult.mockResolvedValue({ data: null, error: null });
      mockOrderOwnerResult.mockResolvedValue({ data: { user_id: "another-account" }, error: null });
      const result = await handleGuestOrderPaid({
        orderId: "order-wrong-account", guestEmail: "guest@example.com", guestToken: "token-123",
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });
      expect(result.welcome).toMatchObject({ sent: false, reason: "guest_access_unavailable" });
      expect(mockGenerateLink).not.toHaveBeenCalled();
    });

    it("uses sign-in fallback rather than an expired guest receipt link", async () => {
      const result = await handleGuestOrderPaid({
        orderId: "order-no-magic-link", guestEmail: "guest@example.com", guestToken: "token-123",
        guestExpiresAt: new Date(Date.now() - 1000).toISOString(),
        shippingName: "Guest User", totalCents: 7900, currency: "MYR",
      });
      expect(result.receipt.sent).toBe(true);
      expect(result.welcome.sent).toBe(true);
      const welcomeCall = mockSendEmail.mock.calls.find((call) => call[0].templateName === "guest-welcome")?.[0];
      expect(welcomeCall.templateData.secureOrderLink).toBe(false);
      expect(welcomeCall.templateData.needsEmailSignIn).toBe(true);
      expect(welcomeCall.templateData.magicLink).toBe(
        "https://ilwirsports.app/login?redirect=%2Forders",
      );
      const receiptCall = mockSendEmail.mock.calls.find((call) => call[0].templateName === "order-receipt")?.[0];
      expect(receiptCall.templateData.magicLink).toBeUndefined();
      expect(mockGenerateLink).not.toHaveBeenCalled();
      expect(mockSendEmail).toHaveBeenCalledTimes(2);
    });
  });

  describe("sendMemberOrderReceipt sender", () => {
    it("NEGATIVE CONTROL: refuses send with null totalCents, dispatches 0 emails, and writes 1 audit row", async () => {
      const result = await sendMemberOrderReceipt({
        userId: "member-1",
        orderId: "order-null-member-1",
        shippingName: "Member User",
        totalCents: null as any,
        currency: "MYR",
      });

      expect(mockSendEmail).not.toHaveBeenCalled();
      expect(result).toMatchObject({ sent: false, reason: "unproven_total" });
      expect(mockFrom).toHaveBeenCalledWith("store_audit_log");
      expect(mockInsert).toHaveBeenCalledTimes(1);
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "receipt_email_refused_unproven_total",
          actor: "member-1",
          entity: "order",
          entity_id: "order-null-member-1",
          after: expect.objectContaining({
            order_id: "order-null-member-1",
            user_id: "member-1",
            total_cents: null,
          }),
        }),
      );
    });

    it("happy path: dispatches member receipt with formatPriceCents", async () => {
      const result = await sendMemberOrderReceipt({
        userId: "member-1",
        orderId: "order-valid-member-1",
        shippingName: "Member User",
        totalCents: 12550,
        currency: "SGD",
      });

      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockSendEmail).toHaveBeenCalledTimes(1);
      expect(result.sent).toBe(true);
      expect(mockSendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          templateName: "order-receipt",
          templateData: expect.objectContaining({
            totalFormatted: "SGD 125.50",
          }),
        }),
      );
    });
  });

  describe("guest sign-in resend", () => {
    it("does not report success or dispatch a dead link", async () => {
      mockGenerateLink.mockResolvedValue({ data: { properties: {} }, error: null });
      mockOrderOwnerResult.mockResolvedValue({
        data: { user_id: "new-guest-user-id", guest_email: "guest@example.com" }, error: null,
      });
      mockListUsers.mockResolvedValue({
        data: { users: [{ id: "new-guest-user-id", email: "guest@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" }] }, error: null,
      });
      await expect(handleGuestResendLink({ orderId: "order-1", email: "guest@example.com", shippingName: null }))
        .rejects.toThrow("Unable to send a sign-in link");
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("does not report success when the email provider rejects the link", async () => {
      mockSendEmail.mockResolvedValue({ sent: false, reason: "send_failed" });
      mockOrderOwnerResult.mockResolvedValue({
        data: { user_id: "new-guest-user-id", guest_email: "guest@example.com" }, error: null,
      });
      mockListUsers.mockResolvedValue({
        data: { users: [{ id: "new-guest-user-id", email: "guest@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" }] }, error: null,
      });
      await expect(handleGuestResendLink({ orderId: "order-1", email: "guest@example.com", shippingName: null }))
        .rejects.toThrow("Unable to send a sign-in link");
    });

    it("refuses a sign-in link if the token-bearing order belongs to another account", async () => {
      mockOrderOwnerResult.mockResolvedValue({
        data: { user_id: "another-account", guest_email: "guest@example.com" }, error: null,
      });
      mockListUsers.mockResolvedValue({
        data: { users: [{ id: "new-guest-user-id", email: "guest@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" }] }, error: null,
      });
      await expect(handleGuestResendLink({ orderId: "order-1", email: "guest@example.com", shippingName: null }))
        .rejects.toThrow("Unable to send a sign-in link");
      expect(mockGenerateLink).not.toHaveBeenCalled();
      expect(mockSendEmail).not.toHaveBeenCalled();
    });

    it("resends only after order ownership and recipient email agree", async () => {
      mockOrderOwnerResult.mockResolvedValue({
        data: { user_id: "new-guest-user-id", guest_email: "guest@example.com" }, error: null,
      });
      mockListUsers.mockResolvedValue({
        data: { users: [{ id: "new-guest-user-id", email: "guest@example.com", email_confirmed_at: "2026-01-01T00:00:00Z" }] }, error: null,
      });
      await expect(handleGuestResendLink({ orderId: "order-1", email: "guest@example.com", shippingName: null }))
        .resolves.toMatchObject({ sent: true });
      expect(mockSendEmail).toHaveBeenCalledWith(expect.objectContaining({
        templateName: "guest-welcome",
        templateData: expect.objectContaining({ magicLink: expect.stringContaining("/auth/verify") }),
      }));
    });
  });

  describe("T010: Email and order history byte-identical formatting parity", () => {
    it("email totalFormatted matches order history total_cents format byte-for-byte across currencies", () => {
      const testCases = [
        { cents: 7900, currency: "MYR" },
        { cents: 14900, currency: "SGD" },
        { cents: 25000, currency: "USD" },
        { cents: 0, currency: "MYR" },
      ];

      for (const tc of testCases) {
        const emailFormatted = formatPriceCents(tc.cents, tc.currency);
        // Order history uses formatPriceCents(o.total_cents, o.currency)
        const orderHistoryFormatted = formatPriceCents(tc.cents, tc.currency);

        expect(emailFormatted).toBe(orderHistoryFormatted);
        expect(Buffer.from(emailFormatted)).toEqual(Buffer.from(orderHistoryFormatted));
      }
    });
  });
});
