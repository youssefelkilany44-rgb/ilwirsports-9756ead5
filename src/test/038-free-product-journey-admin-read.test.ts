import { beforeEach, describe, expect, it, vi } from "vitest";

const SOURCE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ACTOR = "33333333-3333-4333-8333-333333333333";
const REVISION = "44444444-4444-4444-8444-444444444444";
const fixture = vi.hoisted(() => ({
  role: true as unknown,
  roleError: null as unknown,
  userId: "33333333-3333-4333-8333-333333333333",
  sources: [] as unknown[],
  products: [] as unknown[],
  policy: null as unknown,
  sourceCount: 0 as number | null,
  productCount: 0 as number | null,
  error: "",
  reads: [] as Array<{
    table: string;
    projection?: string;
    exact?: boolean;
    range?: number[];
    filter?: unknown[];
  }>,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator = (input: unknown): unknown => input;
    const chain = {
      middleware: () => chain,
      inputValidator: (parse: (input: unknown) => unknown) => {
        validator = parse;
        return chain;
      },
      handler: (handler: (input: unknown) => unknown) => (input: { data: unknown }) =>
        handler({
          data: validator(input.data),
          context: {
            userId: fixture.userId,
            supabase: { rpc: async () => ({ data: fixture.role, error: fixture.roleError }) },
          },
        }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const trace: (typeof fixture.reads)[number] = { table };
      fixture.reads.push(trace);
      const query = {
        select: (projection: string, options?: { count?: string }) => {
          trace.projection = projection;
          trace.exact = options?.count === "exact";
          return query;
        },
        order: () => query,
        range: (from: number, to: number) => {
          trace.range = [from, to];
          return query;
        },
        in: (_column: string, ids: unknown[]) => {
          trace.filter = ids;
          return query;
        },
        eq: (_column: string, id: unknown) => {
          trace.filter = [id];
          return query;
        },
        maybeSingle: () => query,
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve({
            data:
              table === "commerce_free_reward_policies"
                ? fixture.sources
                : table === "products"
                  ? fixture.products
                  : fixture.policy,
            error: fixture.error === table ? { message: "private internal database detail" } : null,
            count:
              table === "commerce_free_reward_policies"
                ? fixture.sourceCount
                : fixture.productCount,
          }).then(resolve, reject),
      };
      return query;
    },
  },
}));
import {
  getFreeProductJourneyPolicy,
  listFreeProductJourneySources,
} from "@/lib/free-product-journey-admin-read.functions";

const policy = () => ({
  source_product_id: SOURCE,
  enabled: false,
  revision: REVISION,
  channel: "email",
  locale: "en",
  stages: [{ day: 0, title: "Ready", body: "Your free resource is in your library." }],
  configured_by: ACTOR,
  configured_at: "2026-11-25T01:00:00Z",
  activated_at: null,
});
beforeEach(() => {
  fixture.role = true;
  fixture.roleError = null;
  fixture.userId = ACTOR;
  fixture.error = "";
  fixture.reads = [];
  fixture.sources = [{ source_product_id: SOURCE }];
  fixture.sourceCount = 1;
  fixture.products = [{ id: SOURCE, title: "Training guide" }];
  fixture.productCount = 1;
  fixture.policy = policy();
});

describe("strict-admin free-product journey source/current-policy reads", () => {
  it.each([false, null, "true", 1, {}, []])(
    "rejects non-boolean admin evidence %j before a privileged read",
    async (role) => {
      fixture.role = role;
      await expect(listFreeProductJourneySources({ data: { page: 0 } })).rejects.toThrow(
        "Forbidden",
      );
      expect(fixture.reads).toEqual([]);
    },
  );

  it("fails closed on role-read errors and unauthenticated context", async () => {
    fixture.roleError = { message: "hidden" };
    await expect(
      getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } }),
    ).rejects.toThrow("Role check failed.");
    fixture.roleError = null;
    fixture.userId = "";
    await expect(listFreeProductJourneySources({ data: { page: 0 } })).rejects.toThrow("Forbidden");
    expect(fixture.reads).toEqual([]);
  });

  it("uses an exact-count page of 50 from reward authority and only its matching product names", async () => {
    fixture.sourceCount = 51;
    const result = await listFreeProductJourneySources({ data: { page: 1 } });
    expect(result).toEqual({
      sources: [{ id: SOURCE, title: "Training guide" }],
      page: 1,
      total: 51,
      has_more: false,
    });
    expect(fixture.reads).toEqual([
      {
        table: "commerce_free_reward_policies",
        projection: "source_product_id",
        exact: true,
        range: [50, 99],
      },
      { table: "products", projection: "id,title", exact: true, filter: [SOURCE] },
    ]);
  });

  it("reports verified empty separately from unreadable source data", async () => {
    fixture.sources = [];
    fixture.sourceCount = 0;
    expect(await listFreeProductJourneySources({ data: { page: 0 } })).toMatchObject({
      sources: [],
      total: 0,
      has_more: false,
    });
    expect(fixture.reads).toHaveLength(1);
    fixture.error = "commerce_free_reward_policies";
    await expect(listFreeProductJourneySources({ data: { page: 0 } })).rejects.toThrow(
      "Free-product sources could not be loaded.",
    );
  });

  it.each([null, -1, 1.5, 51])(
    "rejects missing, invalid or truncated exact-count evidence %j",
    async (count) => {
      fixture.sourceCount = count;
      await expect(listFreeProductJourneySources({ data: { page: 0 } })).rejects.toThrow(
        /could not be/,
      );
    },
  );

  it("rejects repeated source identity and never widens its product lookup", async () => {
    fixture.sources = [{ source_product_id: SOURCE }, { source_product_id: SOURCE }];
    fixture.sourceCount = 2;
    await expect(listFreeProductJourneySources({ data: { page: 0 } })).rejects.toThrow(
      "could not be verified",
    );
    expect(fixture.reads).toHaveLength(1);
  });

  it.each([
    "missing",
    "duplicate",
    "wrong-id",
    "blank-title",
    "extra-field",
    "missing-count",
    "read-error",
  ])("rejects %s product-name evidence", async (scenario) => {
    if (scenario === "missing") fixture.products = [];
    if (scenario === "duplicate") fixture.products = [...fixture.products, ...fixture.products];
    if (scenario === "wrong-id") fixture.products = [{ id: OTHER, title: "Other guide" }];
    if (scenario === "blank-title") fixture.products = [{ id: SOURCE, title: "   " }];
    if (scenario === "extra-field")
      fixture.products = [{ id: SOURCE, title: "Training guide", internal_notes: "private" }];
    if (scenario === "missing-count") fixture.productCount = null;
    if (scenario === "read-error") fixture.error = "products";
    await expect(listFreeProductJourneySources({ data: { page: 0 } })).rejects.toThrow(
      /Free-product names could not be/,
    );
  });

  it("returns the verified selected policy and exact revision without a mutation", async () => {
    expect(await getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } })).toEqual({
      state: "configured",
      policy: policy(),
    });
    expect(fixture.reads[0]).toMatchObject({
      table: "omni_free_journey_policies",
      filter: [SOURCE],
    });
  });

  it("distinguishes absent policy from failed and malformed policy reads", async () => {
    fixture.policy = null;
    expect(await getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } })).toEqual({
      state: "not_configured",
      policy: null,
    });
    fixture.error = "omni_free_journey_policies";
    await expect(
      getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } }),
    ).rejects.toThrow("The current journey policy could not be loaded.");
    fixture.error = "";
    fixture.policy = { ...policy(), revision: "not-a-revision" };
    await expect(
      getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } }),
    ).rejects.toThrow("could not be verified");
  });

  it("rejects another source's policy and duplicate stage days", async () => {
    fixture.policy = { ...policy(), source_product_id: OTHER };
    await expect(
      getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } }),
    ).rejects.toThrow("could not be verified");
    fixture.policy = { ...policy(), stages: [policy().stages[0], policy().stages[0]] };
    await expect(
      getFreeProductJourneyPolicy({ data: { source_product_id: SOURCE } }),
    ).rejects.toThrow("could not be verified");
  });
});
