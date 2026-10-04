/**
 * Phase C — Flex doubles is real, not "coming soon".
 *
 * Before: the server accepted partner ids but the propose UI never sent them
 * ("Doubles partner picker is coming soon"), and an unknown partner id was
 * silently dropped so a "doubles" match was created as singles.
 *
 * Pins:
 *  - doubles leagues render three pickers (partner / opponent / opponent's
 *    partner) and send both partner ids; singles sends none;
 *  - submit stays disabled until all four players are chosen;
 *  - a player picked in one slot is disabled ("Taken") in the others;
 *  - the server refuses half-doubles, duplicate players, and unknown partners.
 */
import { describe, expect, it, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const proposeSpy = vi.fn(async (_args: unknown) => ({ matchId: "m-1", threadId: "t-1" }));
const PLAYERS = [
  { user_id: "me", status: "active", division_id: "d1", rating: 1500, display_name: "Me", avatar_url: null, display_tier: "free" },
  { user_id: "u-ali", status: "active", division_id: "d1", rating: 1510, display_name: "Ali", avatar_url: null, display_tier: "free" },
  { user_id: "u-bilal", status: "active", division_id: "d1", rating: 1490, display_name: "Bilal", avatar_url: null, display_tier: "free" },
  { user_id: "u-omar", status: "active", division_id: "d1", rating: 1520, display_name: "Omar", avatar_url: null, display_tier: "free" },
];

vi.mock("@/lib/flex-leagues.functions", () => ({ proposeFlexMatch: (a: unknown) => proposeSpy(a) }));
vi.mock("@/lib/public-flex-players", () => ({ getPublicFlexPlayers: async () => PLAYERS }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "me" }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children, ...rest }: any) => <a {...rest}>{children}</a>,
}));
vi.mock("@/components/identity/PlayerChip", () => ({
  PlayerChip: ({ displayName }: { displayName: string }) => <span>{displayName}</span>,
}));
vi.mock("@/components/identity/AvatarTier", () => ({ asDisplayTier: (t: string) => t }));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ProposeMatchTab } from "@/components/leagues/flex/ProposeMatchTab";

function renderTab(isDoubles: boolean) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProposeMatchTab seasonId="s-1" divisionId="d1" leagueId="l-1" isDoubles={isDoubles} />
    </QueryClientProvider>,
  );
}

function pick(testId: string, name: string) {
  const box = screen.getByTestId(testId);
  const btn = Array.from(box.querySelectorAll("button")).find((b) => b.textContent?.includes(name));
  if (!btn) throw new Error(`no ${name} in ${testId}`);
  fireEvent.click(btn);
  return btn;
}

beforeEach(() => proposeSpy.mockClear());
afterEach(() => cleanup());

describe("Phase C flex doubles — propose UI", () => {
  it("doubles shows three pickers and no 'coming soon' copy", async () => {
    renderTab(true);
    await waitFor(() => expect(screen.getByTestId("pick-partner")).toBeDefined());
    expect(screen.getByTestId("pick-opponent")).toBeDefined();
    expect(screen.getByTestId("pick-opponent-partner")).toBeDefined();
    expect(document.body.textContent).not.toMatch(/coming soon/i);
  });

  it("keeps submit disabled until all four are picked, and blocks double-picking", async () => {
    renderTab(true);
    await waitFor(() => expect(screen.getByTestId("pick-partner")).toBeDefined());
    const submit = screen.getByRole("button", { name: /propose match/i }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    pick("pick-partner", "Ali");
    // Ali is now taken in the other two pickers.
    const aliInOpp = Array.from(screen.getByTestId("pick-opponent").querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Ali"),
    ) as HTMLButtonElement;
    expect(aliInOpp.disabled).toBe(true);
    pick("pick-opponent", "Bilal");
    expect(submit.disabled).toBe(true);
    pick("pick-opponent-partner", "Omar");
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(proposeSpy).toHaveBeenCalledTimes(1));
    const sent = (proposeSpy.mock.calls[0][0] as { data: Record<string, unknown> }).data;
    expect(sent.partner_user_id).toBe("u-ali");
    expect(sent.opponent_user_id).toBe("u-bilal");
    expect(sent.partner_opponent_user_id).toBe("u-omar");
  });

  it("singles sends no partner ids", async () => {
    renderTab(false);
    await waitFor(() => expect(screen.getByTestId("pick-opponent")).toBeDefined());
    expect(screen.queryByTestId("pick-partner")).toBeNull();
    pick("pick-opponent", "Bilal");
    fireEvent.click(screen.getByRole("button", { name: /propose match/i }));
    await waitFor(() => expect(proposeSpy).toHaveBeenCalledTimes(1));
    const sent = (proposeSpy.mock.calls[0][0] as { data: Record<string, unknown> }).data;
    expect(sent.partner_user_id).toBeNull();
    expect(sent.partner_opponent_user_id).toBeNull();
  });
});

describe("Phase C flex doubles — server guards", () => {
  const SRC = readFileSync(resolve(process.cwd(), "src/lib/flex-leagues.functions.ts"), "utf8");
  const propose = SRC.slice(SRC.indexOf("export const proposeFlexMatch"), SRC.indexOf("// 5) acceptFlexMatch"));
  it("refuses half-doubles, duplicate players and unknown partners", () => {
    expect(propose).toContain('throw new Error("doubles_needs_both_partners")');
    expect(propose).toContain('throw new Error("doubles_players_must_differ")');
    expect(propose).toMatch(/data\.partner_user_id && !pa\) \|\| \(data\.partner_opponent_user_id && !pb\)/);
  });
  it("notifies both named partners", () => {
    expect(propose).toContain("flex_match_proposed_partner:");
  });
});
