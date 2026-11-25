import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHECKED_AT, paidJobRow } from "./fixtures/paid-job-read";
import { decodeAuditPageCursor, encodeAuditPageCursor } from "@/lib/mcp/tools/_audit-page-cursor";

type Read = {
  table: string;
  select?: string;
  actor?: string;
  order: string[];
  limit?: number;
  or?: string;
};
const fixture = vi.hoisted(() => ({
  rows: [] as unknown,
  error: null as unknown,
  thrown: false,
  roleError: false,
  roleThrown: false,
  roles: {} as Record<string, string[]>,
  reads: [] as Read[],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from(table: string) {
      const read: Read = { table, order: [] };
      fixture.reads.push(read);
      if (table === "user_roles" && fixture.roleThrown)
        throw new Error("private role transport credential");
      if (table === "store_paid_delivery_jobs" && fixture.thrown)
        throw new Error("private provider token");
      const query = {
        select(fields: string) {
          read.select = fields;
          return query;
        },
        eq(field: string, value: string) {
          if (field === "user_id") read.actor = value;
          return query;
        },
        order(field: string, options: { ascending: boolean }) {
          read.order.push(`${field}:${options.ascending}`);
          return query;
        },
        limit(limit: number) {
          read.limit = limit;
          return query;
        },
        or(filter: string) {
          read.or = filter;
          return query;
        },
        then(resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) {
          return Promise.resolve(
            table === "user_roles"
              ? {
                  data: (fixture.roles[read.actor ?? ""] ?? []).map((role) => ({ role })),
                  error: fixture.roleError ? { message: "private role database detail" } : null,
                }
              : { data: fixture.rows, error: fixture.error },
          ).then(resolve, reject);
        },
      };
      return query;
    },
  },
}));
import { readStoreBackgroundJobs } from "@/lib/store/background-jobs.server";
beforeEach(() => {
  fixture.rows = [paidJobRow()];
  fixture.error = null;
  fixture.thrown = false;
  fixture.roleError = false;
  fixture.roleThrown = false;
  fixture.roles = {
    alice: ["admin"],
    bob: ["super_admin"],
    member: ["user"],
    manager: ["store_manager"],
  };
  fixture.reads = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(CHECKED_AT));
});
afterEach(() => vi.useRealTimers());

describe("actual paid job read authority", () => {
  it("reads only the bounded redacted projection after current admin authorization", async () => {
    fixture.rows = [paidJobRow(1, { last_error: "customer@example.invalid secret token" })];
    const page = await readStoreBackgroundJobs("alice", {});
    expect(fixture.reads).toEqual([
      { table: "user_roles", select: "role", actor: "alice", order: [] },
      {
        table: "store_paid_delivery_jobs",
        select: "id,kind,status,attempts,created_at,next_attempt_at,lease_until,last_error",
        order: ["created_at:false", "id:false"],
        limit: 26,
      },
    ]);
    expect(page).toMatchObject({
      family: "paid_delivery",
      scope: "paid_delivery_jobs_only",
      returned: 1,
      has_more: false,
      next_before: null,
      checked_at: CHECKED_AT,
      worker_execution_verified: false,
      provider_delivery_verified: false,
    });
    expect(page.jobs[0]).toMatchObject({ recorded_status: "accepted", diagnostic_recorded: true });
    expect(JSON.stringify(page)).not.toMatch(
      /customer@|secret|recipient_user_id|order_id|lease_id|last_error/,
    );
    expect(page).not.toHaveProperty("total_jobs");
  });
  it("keeps tied microseconds and UUIDs intact across a deterministic cursor", async () => {
    fixture.rows = [paidJobRow(2), paidJobRow(1)];
    const first = await readStoreBackgroundJobs("alice", { limit: 1 });
    expect(first.jobs).toHaveLength(1);
    expect(first.has_more).toBe(true);
    expect(decodeAuditPageCursor(first.next_before!)).toEqual({
      at: "2026-11-25T05:00:00.123456Z",
      id: paidJobRow(2).id,
    });
    fixture.rows = [paidJobRow(1)];
    fixture.reads = [];
    const next = await readStoreBackgroundJobs("bob", { limit: 1, before: first.next_before });
    expect(next.has_more).toBe(false);
    expect(next.next_before).toBeNull();
    expect(fixture.reads[0].actor).toBe("bob");
    expect(fixture.reads[1].or).toBe(
      `created_at.lt.2026-11-25T05:00:00.123456Z,and(created_at.eq.2026-11-25T05:00:00.123456Z,id.lt.${paidJobRow(2).id})`,
    );
  });
  it("keeps an explicit empty page distinct from a failed or null source", async () => {
    fixture.rows = [];
    expect(await readStoreBackgroundJobs("alice", {})).toMatchObject({
      jobs: [],
      returned: 0,
      has_more: false,
    });
    fixture.error = { message: "private connection detail" };
    await expect(readStoreBackgroundJobs("alice", {})).rejects.toThrow(
      /^BACKGROUND_JOBS_UNAVAILABLE$/,
    );
    fixture.error = null;
    fixture.rows = null;
    await expect(readStoreBackgroundJobs("alice", {})).rejects.toThrow(/^BACKGROUND_JOBS_INVALID$/);
  });
  it.each([
    { label: "partial row", value: [{}] },
    { label: "duplicate rows", value: [paidJobRow(), paidJobRow()] },
    {
      label: "overlong page",
      value: Array.from({ length: 27 }, (_, index) => paidJobRow(index + 1)),
    },
    { label: "invented state", value: [{ ...paidJobRow(), status: "delivered" }] },
    {
      label: "invalid timestamp offset with no lease",
      value: [{ ...paidJobRow(), created_at: "2026-11-25T00:00:00+99:99", lease_until: null }],
    },
  ])("refuses $label without fabricating an empty queue", async ({ value }) => {
    fixture.rows = value;
    await expect(readStoreBackgroundJobs("alice", {})).rejects.toThrow(/^BACKGROUND_JOBS_INVALID$/);
  });
  it("redacts thrown transport details", async () => {
    fixture.thrown = true;
    await expect(readStoreBackgroundJobs("alice", {})).rejects.toThrow(
      /^BACKGROUND_JOBS_UNAVAILABLE$/,
    );
  });
  it("redacts a thrown role transport and never reads private jobs without verified authority", async () => {
    fixture.roleThrown = true;
    await expect(readStoreBackgroundJobs("alice", {})).rejects.toThrow(/^Admin access required$/);
    expect(fixture.reads.some((read) => read.table === "store_paid_delivery_jobs")).toBe(false);
  });
  it.each(["", "member", "manager", "unknown"])(
    "denies %s before reading the private job ledger",
    async (actor) => {
      await expect(readStoreBackgroundJobs(actor, {})).rejects.toThrow(/^Admin access required$/);
      expect(fixture.reads.some((read) => read.table === "store_paid_delivery_jobs")).toBe(false);
    },
  );
  it("rechecks a demoted admin and a failed role lookup for every cursor page", async () => {
    await readStoreBackgroundJobs("alice", {});
    fixture.reads = [];
    fixture.roles.alice = ["user"];
    await expect(
      readStoreBackgroundJobs("alice", { before: encodeAuditPageCursor(paidJobRow()) }),
    ).rejects.toThrow(/^Admin access required$/);
    expect(fixture.reads.some((read) => read.table === "store_paid_delivery_jobs")).toBe(false);
    fixture.roles.alice = ["admin"];
    fixture.roleError = true;
    await expect(readStoreBackgroundJobs("alice", {})).rejects.toThrow(/^Admin access required$/);
  });
  it("rejects cursor injection and actor-supplied scope before the job read", async () => {
    const before = Buffer.from(
      JSON.stringify({ v: 1, at: "2026-11-25T00:00:00Z),id.gt.0", id: paidJobRow().id }),
    ).toString("base64url");
    await expect(readStoreBackgroundJobs("alice", { before })).rejects.toThrow(
      /^BACKGROUND_JOBS_CURSOR_INVALID$/,
    );
    await expect(readStoreBackgroundJobs("alice", { actor_id: "bob" })).rejects.toThrow();
    expect(fixture.reads.some((read) => read.table === "store_paid_delivery_jobs")).toBe(false);
  });
});
