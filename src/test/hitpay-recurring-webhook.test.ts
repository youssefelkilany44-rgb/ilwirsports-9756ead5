import { describe, expect, it } from "vitest";
import {
  isBlockingBillingStatus,
  isTerminalStatus,
  parseRecurringBillingEvent,
  recurringEventRejection,
  recurringStatusAction,
} from "@/lib/hitpay-recurring-webhook";

/**
 * Fixtures built from the shape measured on four verified live deliveries
 * (recurring_billing.subscription_updated, 2026-12-14T06:39Z). The stored rows keep only
 * the body shape and its sha256, not the body, so these values are representative
 * rather than the original bytes. Field names are exactly the live ones.
 */
const LIVE_SHAPE = {
  event: "recurring_billing.subscription_updated",
  changed_fields: ["status", "updated_at"],
  recurring_billing: {
    id: "a374e071-8cec-449d-8c99-1066972d2c95",
    status: "active",
    reference: "mem_d1469910-26c1-4d8a-9f11-7595c28cde6a",
    amount: 1200,
    price: 12,
    currency: "MYR",
    customer_email: "QA-Admin@ilwirsports.app",
    name: "ILWIR plus",
    cycle: "monthly",
    created_at: "2026-12-14T04:49:30Z",
    updated_at: "2026-12-14T06:39:04Z",
    expires_at: "2027-01-14T04:49:30Z",
    total_charge: 12,
    times_charged: 0,
    times_to_be_charged: 0,
    business_recurring_plans_id: null,
    url: "https://billing.hit-pay.com/9913fd23-1dc6-4a45-afbb-5fea837ae6a2/recurring-plan/a374e071-8cec-449d-8c99-1066972d2c95",
    webhook_retry_count: 0,
  },
};

describe("parseRecurringBillingEvent", () => {
  it("reads the subscription id from recurring_billing.id", () => {
    const parsed = parseRecurringBillingEvent(LIVE_SHAPE);
    expect(parsed).not.toBeNull();
    expect(parsed!.subscriptionId).toBe("a374e071-8cec-449d-8c99-1066972d2c95");
    expect(parsed!.idPath).toBe("recurring_billing.id");
  });

  it("reads status, reference, currency and email from the billing object", () => {
    const parsed = parseRecurringBillingEvent(LIVE_SHAPE)!;
    expect(parsed.status).toBe("active");
    expect(parsed.reference).toBe("mem_d1469910-26c1-4d8a-9f11-7595c28cde6a");
    expect(parsed.currency).toBe("myr");
    expect(parsed.customerEmail).toBe("qa-admin@ilwirsports.app");
    expect(parsed.changedFields).toEqual(["status", "updated_at"]);
  });

  it("is never charge evidence", () => {
    const parsed = parseRecurringBillingEvent(LIVE_SHAPE)!;
    expect(parsed.isCharge).toBe(false);
    expect(parsed.blocksCheckout).toBe(true);
    expect(parsed.terminal).toBe(false);
  });

  it("treats canceled and inactive as terminal and non-blocking", () => {
    for (const status of ["canceled", "inactive", "completed", "CANCELED"]) {
      const parsed = parseRecurringBillingEvent({
        ...LIVE_SHAPE,
        recurring_billing: { ...LIVE_SHAPE.recurring_billing, status },
      })!;
      expect(parsed.terminal).toBe(true);
      expect(parsed.blocksCheckout).toBe(false);
      expect(recurringEventRejection(parsed)).toBeNull();
    }
  });

  it("treats paused as neither terminal nor blocking", () => {
    const parsed = parseRecurringBillingEvent({
      ...LIVE_SHAPE,
      recurring_billing: { ...LIVE_SHAPE.recurring_billing, status: "paused" },
    })!;
    expect(parsed.terminal).toBe(false);
    expect(parsed.blocksCheckout).toBe(false);
  });

  it("parks a body with no status", () => {
    const parsed = parseRecurringBillingEvent({
      ...LIVE_SHAPE,
      recurring_billing: { ...LIVE_SHAPE.recurring_billing, status: undefined },
    })!;
    expect(recurringEventRejection(parsed)).toBe("no_status_in_body");
  });

  it("parks a body whose id is not a UUID", () => {
    const parsed = parseRecurringBillingEvent({
      ...LIVE_SHAPE,
      recurring_billing: { ...LIVE_SHAPE.recurring_billing, id: "not-a-uuid" },
    })!;
    expect(parsed.subscriptionId).toBeNull();
    expect(recurringEventRejection(parsed)).toBe("no_subscription_id_in_body");
  });

  it("still accepts the older top-level subscription_id", () => {
    const parsed = parseRecurringBillingEvent({
      event: "recurring_billing.subscription_updated",
      subscription_id: "b374e071-8cec-449d-8c99-1066972d2c95",
      status: "scheduled",
    })!;
    expect(parsed.idPath).toBe("subscription_id");
    expect(parsed.subscriptionId).toBe("b374e071-8cec-449d-8c99-1066972d2c95");
    expect(parsed.status).toBe("scheduled");
  });

  it("returns null for a charge delivery", () => {
    expect(
      parseRecurringBillingEvent({ event: "charge.created", charge_id: "ch_123", amount: 1200, status: "succeeded" }),
    ).toBeNull();
  });

  it("returns null for a body that is not a recurring event at all", () => {
    expect(parseRecurringBillingEvent({ hello: "world" })).toBeNull();
    expect(parseRecurringBillingEvent(null)).toBeNull();
    expect(parseRecurringBillingEvent("nope")).toBeNull();
  });

  it("accepts a numeric string amount", () => {
    const parsed = parseRecurringBillingEvent({
      ...LIVE_SHAPE,
      recurring_billing: { ...LIVE_SHAPE.recurring_billing, amount: "1200" },
    })!;
    expect(parsed.amountMinor).toBe(1200);
  });
});

describe("status helpers", () => {
  it("agrees with the guard's blocking rule", () => {
    expect(isBlockingBillingStatus("scheduled")).toBe(true);
    expect(isBlockingBillingStatus("active")).toBe(true);
    expect(isBlockingBillingStatus("retrying")).toBe(true);
    expect(isBlockingBillingStatus("canceled")).toBe(false);
    expect(isBlockingBillingStatus(undefined)).toBe(false);
  });

  it("names the terminal statuses", () => {
    expect(isTerminalStatus("canceled")).toBe(true);
    expect(isTerminalStatus("inactive")).toBe(true);
    expect(isTerminalStatus("active")).toBe(false);
  });

  it("ends the subscription on a terminal status and does nothing otherwise", () => {
    expect(recurringStatusAction("canceled")).toBe("end_subscription");
    expect(recurringStatusAction("inactive")).toBe("end_subscription");
    expect(recurringStatusAction("active")).toBe("none");
    expect(recurringStatusAction("scheduled")).toBe("none");
    expect(recurringStatusAction(undefined)).toBe("none");
  });
});
