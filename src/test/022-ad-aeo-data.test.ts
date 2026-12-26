import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: any = {
      validator: null,
      inputValidator(validator: (value: unknown) => unknown) {
        chain.validator = validator;
        return chain;
      },
      handler(handler: (args: { data: unknown }) => unknown) {
        return async (args: { data?: unknown } = {}) => handler({
          data: chain.validator ? chain.validator(args.data) : args.data,
        });
      },
    };
    return chain;
  },
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const query: any = {
        select: () => query,
        eq: () => query,
        ilike: () => query,
        or: () => query,
        in: () => query,
        is: () => query,
        neq: () => query,
        gte: () => query,
        order: () => query,
        limit: () => query,
        maybeSingle: () => Promise.resolve(state.results[table]),
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          Promise.resolve(state.results[table]).then(resolve, reject),
      };
      return query;
    },
  },
}));

import {
  getSportCityHub,
  getSportHub,
  listSportHubCoverage,
} from "@/lib/sports-hub.functions";

const empty = () => ({ data: [], error: null });
const publicErrorMessage = "Unable to load sport hub data. Please try again.";

beforeEach(() => {
  state.results = {
    sports: { data: { id: "sport-1", name: "Futsal" }, error: null },
    sessions: empty(),
    clubs: empty(),
    articles: empty(),
  };
});

describe("T109 sport hub read failures stay distinct from empty data", () => {
  it.each(["sessions", "clubs", "articles"] as const)(
    "does not publish a partial sport hub when the %s read fails",
    async (table) => {
      state.results[table] = {
        data: table === "articles" ? [{ slug: "guide", title: "Factual guide" }] : [],
        error: { message: "private database detail" },
      };

      await expect((getSportHub as any)({ data: { sport: "futsal" } })).rejects.toMatchObject({
        message: publicErrorMessage,
      });
    },
  );

  it.each(["sessions", "clubs", "articles"] as const)(
    "does not publish a partial city hub when the %s read fails",
    async (table) => {
      state.results[table] = {
        data: table === "sessions"
          ? [{ id: "s1", title: "Real session", city: "Kuala Lumpur" }]
          : [],
        error: { message: "private database detail" },
      };

      await expect((getSportCityHub as any)({
        data: { sport: "futsal", city: "kuala-lumpur" },
      })).rejects.toMatchObject({ message: publicErrorMessage });
    },
  );

  it.each(["sessions", "clubs", "articles"] as const)(
    "does not return incomplete sitemap coverage when the %s read fails",
    async (table) => {
      state.results[table] = {
        data: [],
        error: { message: "private database detail" },
      };

      await expect((listSportHubCoverage as any)()).rejects.toMatchObject({
        message: publicErrorMessage,
      });
    },
  );

  it("does not treat a failed sport lookup as a missing sport for the sport hub", async () => {
    state.results.sports = { data: null, error: { message: "private database detail" } };

    await expect((getSportHub as any)({ data: { sport: "futsal" } })).rejects.toMatchObject({
      message: publicErrorMessage,
    });
  });

  it("does not treat a failed sport lookup as a missing sport for the city hub", async () => {
    state.results.sports = { data: null, error: { message: "private database detail" } };

    await expect((getSportCityHub as any)({
      data: { sport: "futsal", city: "kuala-lumpur" },
    })).rejects.toMatchObject({ message: publicErrorMessage });
  });

  it("keeps successful empty results distinct from query failures", async () => {
    await expect((getSportHub as any)({ data: { sport: "futsal" } })).resolves.toMatchObject({
      hasContent: false,
      recentSessions: [],
      topClubs: [],
      articles: [],
    });
    await expect((getSportCityHub as any)({
      data: { sport: "futsal", city: "kuala-lumpur" },
    })).resolves.toMatchObject({
      hasContent: false,
      indexable: false,
      recentSessions: [],
      topClubs: [],
      articles: [],
    });
    await expect((listSportHubCoverage as any)()).resolves.toEqual([]);
  });
});
