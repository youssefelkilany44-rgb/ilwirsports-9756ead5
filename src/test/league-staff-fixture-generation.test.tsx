// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  generateFixtures: vi.fn(),
  fixtureInputs: {
    sport: "football",
    played_count: 1,
    teams: [
      { id: "11111111-1111-4111-8111-111111111111", roster_count: 11 },
      { id: "22222222-2222-4222-8222-222222222222", roster_count: 11 },
    ],
    fixture_version: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  },
  rpcError: null as { message: string } | null,
}));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (...args: unknown[]) => mocks.rpc(...args) },
}));
vi.mock("@/lib/leagues.functions", () => ({
  generateFixtures: (...args: unknown[]) => mocks.generateFixtures(...args),
}));

import {
  FixtureGenerationControl,
  type FixtureSeasonOption,
} from "@/components/leagues/admin/FixtureGenerationControl";
import { LINKED_FIXTURE_DATA_ERROR } from "@/lib/league-fixture-safety";

const season = { id: "33333333-3333-4333-8333-333333333333", name: "2026 Season", status: "active" as const };

function mount(status: FixtureSeasonOption["status"] = "active") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FixtureGenerationControl leagueId="44444444-4444-4444-8444-444444444444" season={{ ...season, status }} />
    </QueryClientProvider>,
  );
}

async function clickPreview() {
  const button = await screen.findByRole("button", { name: /preview fixture schedule/i });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

beforeEach(() => {
  mocks.fixtureInputs.fixture_version = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  mocks.fixtureInputs.played_count = 1;
  mocks.rpcError = null;
  mocks.rpc.mockReset().mockImplementation(async () => ({ data: { ...mocks.fixtureInputs }, error: mocks.rpcError }));
  mocks.generateFixtures.mockReset().mockResolvedValue({ count: 2, replacedResults: 1 });
});

afterEach(() => cleanup());

describe("staff fixture generation control", () => {
  it("warns of the exact result count and cancellation makes no write", async () => {
    mocks.fixtureInputs.played_count = 2;
    mount();
    await clickPreview();
    const preview = await screen.findByRole("region", { name: /fixture schedule preview/i });
    expect(preview).toHaveTextContent("removes 2 recorded results and resets the standings");
    expect(preview).toHaveTextContent("This cannot be undone");
    expect(preview).toHaveClass("border-amber-400/30");
    expect(mocks.generateFixtures).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(mocks.generateFixtures).not.toHaveBeenCalled();
  });

  it("sends no played-result override when there are no recorded results", async () => {
    mocks.fixtureInputs.played_count = 0;
    mount();
    await clickPreview();
    await screen.findByRole("region", { name: /fixture schedule preview/i });
    expect(mocks.generateFixtures).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /confirm replacement/i }));
    await waitFor(() => expect(mocks.generateFixtures).toHaveBeenCalledWith({
      data: expect.objectContaining({ replace_played: false }),
    }));
  });

  it("requires a readable snapshot, previews replacement, and sends that exact version on confirm", async () => {
    mocks.rpcError = { message: "fixture projection unavailable" };
    mount();

    expect(await screen.findByRole("alert")).toHaveTextContent("No schedule action is available until it can be verified");
    expect(screen.queryByRole("button", { name: /preview fixture schedule/i })).not.toBeInTheDocument();

    mocks.rpcError = null;
    fireEvent.click(screen.getByRole("button", { name: /retry fixture state/i }));
    await clickPreview();

    const preview = await screen.findByRole("region", { name: /fixture schedule preview/i });
    expect(preview).toHaveTextContent("2 confirmed teams · 2 new fixtures");
    expect(preview).toHaveTextContent("removes 1 recorded result and resets the standings");
    fireEvent.click(screen.getByRole("button", { name: /confirm replacement/i }));

    await waitFor(() =>
      expect(mocks.generateFixtures).toHaveBeenCalledWith({
        data: {
          season_id: season.id,
          replace_played: true,
          expected_fixture_version: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Generated 2 fixtures");
  });

  it("requires manual refresh and a new preview after an uncertain write", async () => {
    mocks.generateFixtures
      .mockRejectedValueOnce(new Error("Could not confirm whether the schedule was saved."))
      .mockResolvedValueOnce({ count: 2, replacedResults: 0 });
    mount();

    await clickPreview();
    await screen.findByRole("region", { name: /fixture schedule preview/i });
    mocks.fixtureInputs.fixture_version = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    fireEvent.click(screen.getByRole("button", { name: /confirm replacement/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent("could not be confirmed");
    expect(mocks.generateFixtures).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: /preview fixture schedule/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /refresh fixture state/i }));
    expect(await screen.findByText(/State refreshed\. Review a new preview/)).toBeInTheDocument();
    await clickPreview();
    await screen.findByRole("region", { name: /fixture schedule preview/i });
    fireEvent.click(screen.getByRole("button", { name: /confirm replacement/i }));

    await waitFor(() => expect(mocks.generateFixtures).toHaveBeenCalledTimes(2));
    expect(mocks.generateFixtures.mock.calls[1][0]).toMatchObject({
      data: { expected_fixture_version: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
    });
  });

  it("warns that linked records block replacement and shows the actionable refusal", async () => {
    mocks.fixtureInputs.played_count = 0;
    mocks.generateFixtures.mockRejectedValueOnce(new Error(LINKED_FIXTURE_DATA_ERROR));
    mount();
    await clickPreview();
    const preview = await screen.findByRole("region", { name: /fixture schedule preview/i });
    expect(preview).toHaveTextContent(
      "linked squad, media, match event or MVP records cannot be replaced",
    );
    fireEvent.click(screen.getByRole("button", { name: /confirm replacement/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(LINKED_FIXTURE_DATA_ERROR);
    expect(mocks.generateFixtures).toHaveBeenCalledTimes(1);
  });

  it.each(["completed", "archived"] as const)("keeps %s seasons read-only", async (status) => {
    mount(status);
    expect(await screen.findByText(new RegExp(`${status[0].toUpperCase()}${status.slice(1)} seasons are read-only`)))
      .toHaveAttribute("role", "status");
    expect(screen.queryByRole("button", { name: /preview fixture schedule/i })).not.toBeInTheDocument();
  });
});
