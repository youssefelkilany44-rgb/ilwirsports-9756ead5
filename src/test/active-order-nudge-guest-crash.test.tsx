vi.mock("@/hooks/use-customer-commerce-realtime", () => ({ useCustomerCommerceRealtime: () => undefined }));
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

/**
 * Regression lock for the TestSprite-caught guest crash
 * (runId bb515955…): on /store, ActiveOrderNudge received a non-array
 * error payload from the auth-gated getMyOrders and called .find() on it →
 * "(o ?? []).find is not a function" crashed the whole Storefront.
 *
 * The fix narrows with Array.isArray() before .find(), and gates the query
 * with enabled:Boolean(user). We drive useQuery's return value directly so
 * the test isolates the render guard against any shape the query can yield.
 */
let mockUser: unknown = null;
let mockData: unknown;

vi.mock("@/lib/auth-lapse",()=>({useIsAuthLapsed:()=>false}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mockUser, authConfirmed: true, actorRevision: 1 }) }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/query-client", () => ({
  withAuthFallbackArray: (fn: any) => fn,
}));
vi.mock("@/lib/orders.functions", () => ({ getMyOrders: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mockData }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: any) => children,
}));

import { ActiveOrderNudge } from "@/components/store/ActiveOrderNudge";

afterEach(() => {
  cleanup();
  mockUser = null;
  mockData = undefined;
});

describe("ActiveOrderNudge — guest / non-array resilience", () => {
  it("renders nothing (no throw) when the query yields an error object", () => {
    mockData = { error: "unauthorized" };
    const { container } = render(<ActiveOrderNudge />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for undefined / null / string payloads", () => {
    for (const payload of [undefined, null, "nope", 42]) {
      mockData = payload;
      const { container } = render(<ActiveOrderNudge />);
      expect(container).toBeEmptyDOMElement();
      cleanup();
    }
  });

  it("renders nothing for an empty array (no active order)", () => {
    mockData = [];
    const { container } = render(<ActiveOrderNudge />);
    expect(container).toBeEmptyDOMElement();
  });

  it("skips array entries that are not objects without throwing", () => {
    mockData = [null, "x", { status: "delivered" }];
    const { container } = render(<ActiveOrderNudge />);
    // delivered is terminal → not nudged; null/string are ignored safely
    expect(container).toBeEmptyDOMElement();
  });

  it("surfaces the most recent active order when the payload is a valid array", () => {
    mockUser = { id: "u1" };
    mockData = [{ id: "abcd1234ef", status: "shipped" }];
    const { container } = render(<ActiveOrderNudge />);
    expect(container.textContent).toContain("Track order");
    expect(container.textContent).toContain("shipped");
  });
});
