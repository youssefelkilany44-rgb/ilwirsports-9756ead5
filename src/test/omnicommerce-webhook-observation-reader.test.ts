import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Read = {
  table: string;
  projection?: string;
  orders: string[];
  limit?: number;
  since?: string;
};
const fixture = vi.hoisted(() => ({
  rows: [] as unknown,
  error: null as null | { message: string },
  roleError: false,
  transportError: false,
  roles: ["admin"],
  reads: [] as Read[],
}));
function database() {
  return {
    from(table: string) {
      const read: Read = { table, orders: [] };
      fixture.reads.push(read);
      const query = {
        select(projection: string) {
          read.projection = projection;
          return query;
        },
        order(field: string, options: { ascending: boolean }) {
          read.orders.push(`${field}:${options.ascending}`);
          return query;
        },
        limit(limit: number) {
          read.limit = limit;
          return query;
        },
        gte(_field: string, since: string) {
          read.since = since;
          return query;
        },
        eq: () => query,
        gt: () => query,
        or: () => query,
        then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          const observation =
            table === "webhook_events" && read.projection?.includes("signature_valid");
          if (observation && fixture.transportError)
            return Promise.reject(new Error("private transport credential detail")).then(
              resolve,
              reject,
            );
          return Promise.resolve({
            data:
              table === "user_roles"
                ? fixture.roles.map((role) => ({ role }))
                : observation
                  ? fixture.rows
                  : [],
            error:
              table === "user_roles" && fixture.roleError
                ? { message: "role lookup unavailable" }
                : observation
                  ? fixture.error
                  : null,
          }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let parse = (value: unknown): unknown => value;
    const chain = {
      middleware: () => chain,
      inputValidator: (validator: (value: unknown) => unknown) => {
        parse = validator;
        return chain;
      },
      handler: (handler: (value: unknown) => unknown) => (input?: { data?: unknown }) =>
        handler({
          data: parse(input?.data),
          context: { supabase: database(), userId: "test-reader" },
        }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => database().from(table) },
}));
vi.mock("@/lib/store/order-entitlement-fulfilment.server", () => ({
  entitlementOnlyFulfilmentRefusal: vi.fn(),
  isPhysicalFulfilmentAction: vi.fn(),
}));
vi.mock("@/lib/store/product-payment-rails.server", () => ({ saveProductPaymentRails: vi.fn() }));
vi.mock("@/lib/store/catalog-rollback.server", () => ({ executeStaffCatalogRollback: vi.fn() }));
vi.mock("@/lib/store-health.server", () => ({
  probePublicCatalogue: async () => ({ ok: true, summary: "Unrelated fixture catalogue" }),
}));
vi.mock("@/lib/hitpay-runtime.server", () => ({
  resolveHitpayCurrentMode: async () => ({ mode: "sandbox" }),
  resolveHitpayRuntime: async () => ({ credentialSource: "fixture" }),
}));

import { getAutomationJobs, getStoreHealth } from "@/lib/store-admin.functions";

const row = (index = 1) => ({
  id: `11111111-1111-4111-8111-${index.toString(16).padStart(12, "0")}`,
  provider: "hitpay",
  event_type: "completed",
  order_id: null,
  signature_valid: true,
  http_status: 200,
  error: "signature_verified_with_secondary_salt:HITPAY_SANDBOX_SALT:salt_slot=active",
  created_at: "2026-11-25T02:29:00Z",
});
beforeEach(() => {
  fixture.rows = [row()];
  fixture.error = null;
  fixture.roles = ["admin"];
  fixture.roleError = false;
  fixture.transportError = false;
  fixture.reads = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-25T02:30:00Z"));
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("<urlset><url></url></urlset>")),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("actual automation observation reader", () => {
  it("reads a stable bounded sample and projects informational provenance", async () => {
    const result = await getAutomationJobs();
    expect(result).toMatchObject({
      summary: { total: 1, observed: 1, failed: 0, unknown: 0 },
      source: "webhook_events",
      direction: "inbound_and_internal_observations",
      origin: "unverified",
      scope: "latest_observations",
      limit: 100,
      has_more: false,
      checked_at: "2026-11-25T02:30:00.000Z",
    });
    expect(result.jobs[0]).toMatchObject({
      state: "observed",
      evidence: "secondary_signature_note",
    });
    expect(fixture.reads.find((r) => r.table === "webhook_events")).toEqual({
      table: "webhook_events",
      projection:
        "id, provider, event_type, order_id, signature_valid, http_status, error, created_at",
      orders: ["created_at:false", "id:false"],
      limit: 101,
    });
    expect(JSON.stringify(result)).not.toContain("HITPAY_SANDBOX_SALT");
  });

  it("shows 100 returned rows and explicit extra-row coverage without global totals", async () => {
    fixture.rows = Array.from({ length: 101 }, (_, i) => row(i + 1));
    const result = await getAutomationJobs();
    expect(result.jobs).toHaveLength(100);
    expect(result.summary.total).toBe(100);
    expect(result.has_more).toBe(true);
    expect(result).not.toHaveProperty("total_jobs");
  });

  it("keeps an explicit empty read separate from a read failure", async () => {
    fixture.rows = [];
    expect(await getAutomationJobs()).toMatchObject({
      jobs: [],
      summary: { total: 0, observed: 0, failed: 0, unknown: 0 },
      has_more: false,
    });
    fixture.error = { message: "private database detail token=do-not-return" };
    await expect(getAutomationJobs()).rejects.toThrow(/^AUTOMATION_JOBS_UNAVAILABLE$/);
  });

  it("sanitizes a thrown transport failure instead of leaking it or fabricating zero", async () => {
    fixture.transportError = true;
    await expect(getAutomationJobs()).rejects.toThrow(/^AUTOMATION_JOBS_UNAVAILABLE$/);
  });

  it.each([
    { label: "null result", value: null },
    { label: "malformed row", value: [{}] },
    { label: "duplicate row", value: [row(), row()] },
    { label: "overlong page", value: Array.from({ length: 102 }, (_, i) => row(i + 1)) },
  ])("rejects $label without fabricating an empty ledger", async ({ value }) => {
    fixture.rows = value;
    await expect(getAutomationJobs()).rejects.toThrow("AUTOMATION_OBSERVATIONS_INVALID");
  });

  it.each(["user", "unknown"])(
    "denies the existing disallowed %s role before the ledger read",
    async (role) => {
      fixture.roles = [role];
      await expect(getAutomationJobs()).rejects.toThrow("Not authorized");
      expect(fixture.reads.some((r) => r.table === "webhook_events")).toBe(false);
    },
  );

  it("keeps existing moderator read access and denies role-read failure", async () => {
    fixture.roles = ["moderator"];
    expect((await getAutomationJobs()).jobs).toHaveLength(1);
    fixture.reads = [];
    fixture.roleError = true;
    await expect(getAutomationJobs()).rejects.toThrow("role lookup unavailable");
    expect(fixture.reads.some((r) => r.table === "webhook_events")).toBe(false);
  });
});

describe("actual same-source health consumer", () => {
  it("does not promote verified informational observations into healthy deliveries", async () => {
    const result = await getStoreHealth();
    const checks = result.checks.filter((c) => c.key === "webhook" || c.key === "automation");
    expect(checks).toHaveLength(2);
    expect(checks.every((c) => c.state === "unknown")).toBe(true);
    expect(checks[1].actual).toContain("0 recorded failures");
    expect(checks[1].actual).toContain("not distinct deliveries or jobs");
    expect(fixture.reads.find((r) => r.projection?.includes("signature_valid"))).toMatchObject({
      orders: ["created_at:false", "id:false"],
      limit: 201,
      since: "2026-11-24T02:30:00.000Z",
    });
  });

  it("retains actual recorded failure evidence without claiming an unchanged order", async () => {
    fixture.rows = [{ ...row(), signature_valid: false, http_status: 401 }];
    const result = await getStoreHealth();
    const checks = result.checks.filter((c) => c.key === "webhook" || c.key === "automation");
    expect(checks.every((c) => c.state === "fail")).toBe(true);
    expect(JSON.stringify(checks)).not.toContain("NOT moved");
  });

  it("reports bounded health coverage and keeps unavailable authority unknown", async () => {
    fixture.rows = Array.from({ length: 201 }, (_, i) => row(i + 1));
    let result = await getStoreHealth();
    expect(result.checks.find((c) => c.key === "automation")?.actual).toContain(
      "200 returned observation rows",
    );
    expect(result.checks.find((c) => c.key === "automation")?.actual).toContain("more rows exist");
    fixture.rows = null;
    result = await getStoreHealth();
    const checks = result.checks.filter((c) => c.key === "webhook" || c.key === "automation");
    expect(checks.every((c) => c.state === "unknown")).toBe(true);
    expect(checks[0].actual).toContain("could not be verified");
  });
});
