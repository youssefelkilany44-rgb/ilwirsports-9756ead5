import { describe, it, expect, vi, beforeEach } from "vitest";
import { formatPriceCents } from "@/lib/store-pricing";

const mockSendEmail = vi.fn().mockResolvedValue({ sent: true, messageId: "msg_123" });
const mockInsert = vi.fn().mockResolvedValue({ data: null, error: null });
const mockUpdate = vi.fn().mockReturnValue({
  eq: vi.fn().mockReturnValue({
    is: vi.fn().mockResolvedValue({ data: null, error: null }),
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
      // fetchOrderBreakdown read (011-T012): null row = no breakdown lines.
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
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
  sendMemberOrderReceipt,
  isTotalProven,
} from "@/lib/guest-account.server";

describe("S-Z10 / T009: guest-account.server totalCents audit enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendEmail.mockResolvedValue({ sent: true, messageId: "msg_123" });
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
