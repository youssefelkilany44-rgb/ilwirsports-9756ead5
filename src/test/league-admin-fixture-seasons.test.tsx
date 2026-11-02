// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const mocks = vi.hoisted(() => ({
  leagueId: "99999999-9999-4999-8999-999999999999",
  grants: [] as Array<Record<string, unknown>>,
  fixtureSeasons: [] as Array<Record<string, unknown>>,
  fixtureSeasonError: null as { message: string } | null,
  fixtureInputError: null as { message: string } | null,
  rpc: vi.fn(),
  from: vi.fn(),
  generateFixtures: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({
    options,
    useParams: () => ({ leagueId: mocks.leagueId }),
  }),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mocks.rpc(...args),
    from: (...args: unknown[]) => mocks.from(...args),
  },
}));
vi.mock("@/lib/leagues.functions", () => ({
  generateFixtures: (...args: unknown[]) => mocks.generateFixtures(...args),
}));
vi.mock("@/lib/leagues/staff-grants", () => ({
  myLeagueStaffGrants: async () => ({ ok: true, grants: mocks.grants }),
}));
vi.mock("@/lib/season-close-readiness.functions", () => ({
  getSeasonCloseReadiness: vi.fn(),
}));

import { Route } from "@/routes/leagues.$leagueId.admin";
import { LocaleStoreProvider } from "@/lib/i18n";

const INPUTS = {
  sport: "football",
  played_count: 0,
  teams: [
    { id: "11111111-1111-4111-8111-111111111111", roster_count: 11 },
    { id: "22222222-2222-4222-8222-222222222222", roster_count: 11 },
  ],
  fixture_version: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
};

function season(id: string, name: string, status: string, created_at: string) {
  return { id, name, status, created_at };
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Page = (Route.options as any).component as React.ComponentType;
  render(
    <QueryClientProvider client={client}>
      <LocaleStoreProvider initial="en"><Page /></LocaleStoreProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.grants = [{
    league_id: mocks.leagueId,
    stages: ["fixtures"],
    expires_at: null,
    revoked_at: null,
  }];
  mocks.fixtureSeasons = [
    season("11111111-1111-4111-8111-111111111111", "Hidden draft", "draft", "2026-10-01T00:00:00Z"),
    season("22222222-2222-4222-8222-222222222222", "Older active", "active", "2026-10-30T00:00:00Z"),
    season("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "Active tie lower id", "active", "2026-10-31T00:00:00Z"),
    season("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "Active latest", "active", "2026-10-31T00:00:00Z"),
  ];
  mocks.fixtureSeasonError = null;
  mocks.fixtureInputError = null;
  mocks.rpc.mockReset().mockImplementation(async (name: string) => {
    if (name === "league_staff_fixture_seasons") {
      return mocks.fixtureSeasonError
        ? { data: null, error: mocks.fixtureSeasonError }
        : { data: mocks.fixtureSeasons, error: null };
    }
    if (name === "league_staff_fixture_inputs") {
      return mocks.fixtureInputError
        ? { data: null, error: mocks.fixtureInputError }
        : { data: INPUTS, error: null };
    }
    throw new Error(`Unexpected RPC: ${name}`);
  });
  mocks.from.mockReset().mockImplementation((table: string) => {
    const builder: any = {
      select: () => builder,
      eq: () => builder,
      in: () => builder,
      maybeSingle: () => Promise.resolve({ data: table === "leagues" ? { name: "League" } : null, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: [], error: null }).then(resolve),
    };
    return builder;
  });
  mocks.generateFixtures.mockReset().mockResolvedValue({ count: 2, replacedResults: 0 });
});

afterEach(() => cleanup());

describe("staff fixture season projection", () => {
  it("uses the scoped projection for hidden seasons and defaults to newest active with an id tie-break", async () => {
    mount();

    const picker = await screen.findByRole("combobox", { name: /season for fixture schedule/i }) as HTMLSelectElement;
    expect(picker.value).toBe("cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    expect(Array.from(picker.options).map((option) => option.textContent)).toEqual([
      "Active latest · active",
      "Active tie lower id · active",
      "Older active · active",
      "Hidden draft · draft",
    ]);
    expect(mocks.rpc).toHaveBeenCalledWith("league_staff_fixture_seasons", { p_league_id: mocks.leagueId });
    expect(mocks.rpc).toHaveBeenCalledWith("league_staff_fixture_inputs", {
      p_season_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    });
    expect(await screen.findByRole("button", { name: /preview fixture schedule/i })).toBeInTheDocument();
  });

  it("shows retry instead of a false empty season state when the scoped projection fails", async () => {
    mocks.fixtureSeasonError = { message: "permission denied" };
    mount();

    expect(await screen.findByRole("alert")).toHaveTextContent("Available seasons could not be read");
    expect(screen.queryByText(/No season is available for this league/)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /season for fixture schedule/i })).not.toBeInTheDocument();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    mocks.fixtureSeasonError = null;
    fireEvent.click(screen.getByRole("button", { name: /retry season list/i }));
    expect(await screen.findByRole("combobox", { name: /season for fixture schedule/i })).toBeInTheDocument();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(3));
  });

  it("does not request the fixture season projection for a non-fixtures stage grant", async () => {
    mocks.grants = [{
      league_id: mocks.leagueId,
      stages: ["teams"],
      expires_at: null,
      revoked_at: null,
    }];
    mount();

    await waitFor(() => expect(document.querySelector('[data-stage="fixtures"]')).toBeInTheDocument());
    expect(mocks.rpc).not.toHaveBeenCalledWith("league_staff_fixture_seasons", expect.anything());
    expect(screen.queryByRole("button", { name: /preview fixture schedule/i })).not.toBeInTheDocument();
  });
});
