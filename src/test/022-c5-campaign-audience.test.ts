import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userSports: [] as Array<{ user_id: string; sport_id: string }>,
  memberships: [] as Array<{
    user_id: string;
    tier: string;
    status: string;
    period_end: string | null;
  }>,
  profiles: [] as Array<{ id: string }>,
  orders: [] as Array<{ user_id: string | null; status: string }>,
  sessionParticipants: [] as Array<{ session_id: string; user_id: string; status: string }>,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const filters: Array<
        | { kind: "in"; column: string; values: string[] }
        | { kind: "eq"; column: string; value: string }
        | { kind: "or"; expression: string }
      > = [];
      let page = { from: 0, to: 999 };
      const rows = () => {
        const source =
          table === "user_sports"
            ? state.userSports
            : table === "memberships"
              ? state.memberships
              : table === "profiles"
                ? state.profiles
              : table === "orders"
                ? state.orders
                : table === "session_participants"
                  ? state.sessionParticipants
              : [];
        return source.filter((row) =>
          filters.every((filter) => {
            if (filter.kind === "in") {
              return filter.values.includes(String((row as Record<string, unknown>)[filter.column]));
            }
            if (filter.kind === "eq") {
              return String((row as Record<string, unknown>)[filter.column]) === filter.value;
            }
            if (filter.kind === "or" && table === "memberships") {
              const periodEnd = (row as (typeof state.memberships)[number]).period_end;
              const cutoff = filter.expression.match(/period_end\.gt\.(.+)$/)?.[1];
              return periodEnd === null || (!!cutoff && new Date(periodEnd) > new Date(cutoff));
            }
            return true;
          }),
        );
      };
      const query: {
        select: () => typeof query;
        in: (column: string, values: string[]) => typeof query;
        eq: (column: string, value: string) => typeof query;
        or: (expression: string) => typeof query;
        order: (column: string) => typeof query;
        range: (from: number, to: number) => typeof query;
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown, reject?: (reason: unknown) => unknown) => Promise<unknown>;
      } = {
        select: () => query,
        in: (column, values) => {
          filters.push({ kind: "in", column, values });
          return query;
        },
        eq: (column, value) => {
          filters.push({ kind: "eq", column, value });
          return query;
        },
        or: (expression) => {
          filters.push({ kind: "or", expression });
          return query;
        },
        order: () => query,
        range: (from: number, to: number) => {
          page = { from, to };
          return query;
        },
        then: (resolve, reject) =>
          Promise.resolve({ data: rows().slice(page.from, page.to + 1), error: null, count: rows().length }).then(
            resolve,
            reject,
          ),
      };
      return query;
    },
  },
}));

import { AudienceSchema, resolveAudienceUserIds } from "@/lib/campaigns.functions";

const SPORT = "00000000-0000-0000-0000-000000000010";
const USER_A = "00000000-0000-0000-0000-000000000001";
const USER_B = "00000000-0000-0000-0000-000000000002";
const USER_OTHER_SPORT = "00000000-0000-0000-0000-000000000003";

describe("campaign audience projections", () => {
  beforeEach(() => {
    state.userSports = [
      { user_id: USER_A, sport_id: SPORT },
      { user_id: USER_B, sport_id: SPORT },
      { user_id: USER_OTHER_SPORT, sport_id: "00000000-0000-0000-0000-000000000011" },
    ];
    state.memberships = [];
    state.profiles = [];
    state.orders = [];
    state.sessionParticipants = [
      { session_id: "00000000-0000-4000-8000-000000000020", user_id: USER_A, status: "joined" },
      { session_id: "00000000-0000-4000-8000-000000000020", user_id: USER_B, status: "waitlist" },
      { session_id: "00000000-0000-4000-8000-000000000020", user_id: USER_OTHER_SPORT, status: "attended" },
      { session_id: "00000000-0000-4000-8000-000000000020", user_id: USER_A, status: "left" },
      { session_id: "00000000-0000-4000-8000-000000000020", user_id: USER_B, status: "kicked" },
      { session_id: "00000000-0000-4000-8000-000000000021", user_id: USER_OTHER_SPORT, status: "joined" },
    ];
  });

  it("previews only users whose real user_sports row matches the selected sport", async () => {
    const parsed = AudienceSchema.safeParse({ type: "sports", sport_ids: [SPORT] });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    await expect(resolveAudienceUserIds(parsed.data)).resolves.toEqual([USER_A, USER_B]);
  });

  it("pages through audience rows beyond the PostgREST default page", async () => {
    state.userSports = Array.from({ length: 1005 }, (_, index) => ({
      user_id: `00000000-0000-4000-8000-${String(index + 100).padStart(12, "0")}`,
      sport_id: SPORT,
    }));
    const parsed = AudienceSchema.safeParse({ type: "sports", sport_ids: [SPORT] });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const users = await resolveAudienceUserIds(parsed.data);
    expect(users).toHaveLength(1005);
    expect(new Set(users).size).toBe(1005);
  });

  it("uses effective membership rows and excludes expired tier entries", async () => {
    state.memberships = [
      {
        user_id: USER_A,
        tier: "plus",
        status: "active",
        period_end: null,
      },
      {
        user_id: USER_A,
        tier: "pro",
        status: "cancelled",
        period_end: new Date(Date.now() + 86_400_000).toISOString(),
      },
      {
        user_id: USER_B,
        tier: "pro",
        status: "active",
        period_end: new Date(Date.now() - 86_400_000).toISOString(),
      },
      {
        user_id: USER_OTHER_SPORT,
        tier: "elite",
        status: "active",
        period_end: null,
      },
    ];
    const parsed = AudienceSchema.safeParse({ type: "tiers", tiers: ["pro", "elite"] });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    await expect(resolveAudienceUserIds(parsed.data)).resolves.toEqual([USER_A, USER_OTHER_SPORT]);
  });

  it("builds the free tier from profiles without a current paid membership", async () => {
    state.profiles = [{ id: USER_A }, { id: USER_B }, { id: USER_OTHER_SPORT }];
    state.memberships = [
      {
        user_id: USER_A,
        tier: "plus",
        status: "active",
        period_end: null,
      },
    ];
    const parsed = AudienceSchema.safeParse({ type: "tiers", tiers: ["free"] });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    await expect(resolveAudienceUserIds(parsed.data)).resolves.toEqual([USER_B, USER_OTHER_SPORT]);
  });

  it("targets only real store orders that reached a paid fulfillment state", async () => {
    state.orders = [
      { user_id: USER_A, status: "paid" },
      { user_id: USER_A, status: "delivered" },
      { user_id: USER_B, status: "packed" },
      { user_id: USER_OTHER_SPORT, status: "pending" },
      { user_id: null, status: "delivered" },
    ];
    const parsed = AudienceSchema.safeParse({ type: "store_buyers" });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    await expect(resolveAudienceUserIds(parsed.data)).resolves.toEqual([USER_A, USER_B]);
  });

  it("targets joined, waitlist, and attended players for the selected session", async () => {
    const parsed = AudienceSchema.safeParse({
      type: "session",
      session_id: "00000000-0000-4000-8000-000000000020",
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    await expect(resolveAudienceUserIds(parsed.data)).resolves.toEqual([USER_A, USER_B, USER_OTHER_SPORT]);
  });
});
