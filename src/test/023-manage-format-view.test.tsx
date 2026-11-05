/** @vitest-environment happy-dom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { ManageSessionSheet } from "@/components/sessions/ManageSessionSheet";
import type { SessionLite } from "@/components/sessions/manage-session-types";
import { renderInLocale } from "./support/locale-provider";

const mocks = vi.hoisted(() => ({
  updateSessionFields: vi.fn(),
  updateSessionSportSettings: vi.fn(),
  getSessionEditableExtras: vi.fn(),
  getSessionLineup: vi.fn(),
  getSessionPrivateLinks: vi.fn(),
  saveSessionLineupSettings: vi.fn(),
  setSessionWhatsappLink: vi.fn(),
  getSessionDeleteEligibility: vi.fn(),
  noopServerFn: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
}));
vi.mock("sonner", () => ({
  toast: {
    dismiss: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    message: vi.fn(),
    success: vi.fn(),
  },
}));
vi.mock("@/components/ui/ilwir", () => ({
  PremiumSheet: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? (
      <div role="dialog" aria-label="Manage session">
        {children}
      </div>
    ) : null,
  PremiumButton: ({
    children,
    variant: _variant,
    size: _size,
    loading: _loading,
    ...props
  }: any) => <button {...props}>{children}</button>,
}));
vi.mock("@/components/sessions/SportSettingsPanel", () => ({ SportSettingsPanel: () => null }));
vi.mock("@/components/sessions/SessionVenueField", () => ({ SessionVenueField: () => null }));
vi.mock("@/components/sessions/SessionLinkEditor", () => ({ SessionLinkEditor: () => null }));
vi.mock("@/lib/venue-display", () => ({
  resolveVenueCity: () => ({ city: null, source: null }),
}));
vi.mock("@/lib/session-manage.functions", () => ({
  updateSessionFields: mocks.updateSessionFields,
  cancelSessionWithBroadcast: mocks.noopServerFn,
  toggleSessionJoinLock: mocks.noopServerFn,
  getSessionChangeHistory: mocks.noopServerFn,
  sendSessionPlayerUpdate: mocks.noopServerFn,
  updateSessionAccess: mocks.noopServerFn,
  getSessionEditableExtras: mocks.getSessionEditableExtras,
  getHostPostableClubs: mocks.noopServerFn,
  updateSessionPaymentQr: mocks.noopServerFn,
  updateSessionClub: mocks.noopServerFn,
  getSessionDeleteEligibility: mocks.getSessionDeleteEligibility,
  deleteSessionForever: mocks.noopServerFn,
}));
vi.mock("@/lib/sessions.functions", () => ({
  updateSessionPrivacy: mocks.noopServerFn,
  updateSessionSportSettings: mocks.updateSessionSportSettings,
}));
vi.mock("@/lib/lineup/lineup.functions", () => ({
  getSessionLineup: mocks.getSessionLineup,
  getSessionPrivateLinks: mocks.getSessionPrivateLinks,
  saveSessionLineupSettings: mocks.saveSessionLineupSettings,
  setSessionWhatsappLink: mocks.setSessionWhatsappLink,
}));
vi.mock("@/hooks/use-user-id", () => ({
  useAuthReady: () => ({ user: null, isReady: false }),
}));
vi.mock("@/lib/current-user", () => ({
  currentUserId: vi.fn(async () => null),
  currentSession: vi.fn(async () => null),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { refreshSession: vi.fn() } },
}));
vi.mock("@/lib/debug/manage-session-log", () => ({
  logManageSession: vi.fn(),
  installManageSessionHydrationProbe: vi.fn(),
}));

const FORMATS = [
  { sportName: "Football", playFormat: "7v7", formation: "2-3-1" },
  { sportName: "Futsal", playFormat: "5v5", formation: "1-2-1" },
] as const;
const originalInnerWidth = window.innerWidth;

function sessionFor(sportName: (typeof FORMATS)[number]["sportName"]): SessionLite {
  return {
    id: `session-${sportName.toLowerCase()}`,
    title: `${sportName} training`,
    description: null,
    start_at: "2026-10-28T10:00:00.000Z",
    end_at: null,
    venue_name: null,
    venue_address: null,
    venue_type: "outdoor",
    capacity: 28,
    fee_cents: 0,
    currency: "MYR",
    min_skill: null,
    status: "scheduled",
    sport_name: sportName,
  };
}

function renderFormatView(sportName: (typeof FORMATS)[number]["sportName"]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session = sessionFor(sportName);
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  renderInLocale(
    <QueryClientProvider client={queryClient}>
      <ManageSessionSheet open onClose={vi.fn()} session={session} focusView="format" />
    </QueryClientProvider>,
    "en",
  );
  return session;
}

function renderGenericEditor(sportName: (typeof FORMATS)[number]["sportName"]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session = sessionFor(sportName);
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
  renderInLocale(
    <QueryClientProvider client={queryClient}>
      <ManageSessionSheet open onClose={vi.fn()} session={session} focusView="editor" />
    </QueryClientProvider>,
    "en",
  );
  return session;
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  vi.mocked(toast.error).mockClear();
  mocks.getSessionEditableExtras.mockImplementation(
    async ({ data }: { data: { session_id: string } }) => {
      const format = data.session_id.endsWith("football") ? "7v7" : "5v5";
      return {
        game_template: null,
        play_format: format,
        min_games_per_team: null,
        include_host: true,
        sport_settings: {},
      };
    },
  );
  mocks.getSessionLineup.mockResolvedValue({
    lineup: {
      enabled: true,
      teamCount: 2,
      formation: "2-3-1",
      teams: [{ name: "Green" }, { name: "Gold" }],
    },
  });
  mocks.getSessionPrivateLinks.mockResolvedValue({ ok: true, whatsappUrl: null });
  mocks.saveSessionLineupSettings.mockResolvedValue({ ok: true });
  mocks.setSessionWhatsappLink.mockResolvedValue({ ok: true });
  mocks.getSessionDeleteEligibility.mockResolvedValue({ deletable: false });
  mocks.noopServerFn.mockResolvedValue({ entries: [] });
  mocks.updateSessionFields.mockResolvedValue({ changes: 0 });
  mocks.updateSessionSportSettings.mockResolvedValue({ changed: false });
});

afterEach(() => {
  cleanup();
  Object.defineProperty(window, "innerWidth", { configurable: true, value: originalInnerWidth });
});

describe.each(FORMATS)("ManageSessionSheet FormatView — $sportName", ({ sportName, formation }) => {
  it("offers only 2–4 teams and previews before saving the selected count at 375px", async () => {
    const session = renderFormatView(sportName);
    expect(window.innerWidth).toBe(375);
    const team2 = await screen.findByRole("button", { name: "2 teams" });
    const team3 = screen.getByRole("button", { name: "3 teams" });
    const team4 = screen.getByRole("button", { name: "4 teams" });
    const teamGroup = screen.getAllByRole("group", { name: "Teams" })[0];

    expect(within(teamGroup).getAllByRole("button")).toHaveLength(3);
    expect(team2.getAttribute("aria-pressed")).toBe("true");
    expect(team3.getAttribute("aria-pressed")).toBe("false");
    expect(team4.getAttribute("aria-pressed")).toBe("false");
    expect(team2.className).toContain("min-h-11");
    expect(team3.className).toContain("min-h-11");
    expect(team4.className).toContain("min-h-11");
    await screen.findByRole("button", { name: new RegExp(`GK \\+ ${formation}`) });

    fireEvent.click(team3);
    expect(mocks.saveSessionLineupSettings).not.toHaveBeenCalled();
    expect(screen.getByTestId("bench-capacity-preview").textContent).toBe("Capacity: 28 → 27");
    fireEvent.click(screen.getByRole("button", { name: "Save lineup changes" }));

    // 28 seats across 3 teams leaves 9 per team; the sub cap is what remains
    // after that shape's starters (7 for 7v7, 5 for 5v5).
    const startersPerTeam = sportName === "Football" ? 7 : 5;
    await waitFor(() =>
      expect(mocks.saveSessionLineupSettings).toHaveBeenCalledWith({
        data: {
          session_id: session.id,
          team_count: 3,
          formation,
          bench_per_team: Math.floor(28 / 3) - startersPerTeam,
          capacity: 27,
        },
      }),
    );
  });

  it("locks generic capacity when an enabled lineup is confirmed", async () => {
    renderGenericEditor(sportName);
    const capacity = await screen.findByRole("spinbutton", { name: "Capacity" });

    expect((capacity as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/capacity follows the active lineup/i)).toBeTruthy();
  });
});

it("fails closed on generic capacity while lineup settings are still loading", async () => {
  mocks.getSessionLineup.mockReturnValue(new Promise(() => undefined));
  renderGenericEditor("Football");

  const capacity = await screen.findByRole("spinbutton", { name: "Capacity" });
  expect((capacity as HTMLInputElement).disabled).toBe(true);
});

it("keeps generic capacity editable for a verified disabled lineup", async () => {
  mocks.getSessionLineup.mockResolvedValue({
    lineup: { enabled: false, teamCount: 2, formation: "2-3-1", teams: [] },
  });
  renderGenericEditor("Football");

  const capacity = await screen.findByRole("spinbutton", { name: "Capacity" });
  // The editor fails closed until the lineup settings settle, so wait for the
  // confirmed "lineup disabled" answer before asserting the input unlocked.
  await waitFor(() => expect((capacity as HTMLInputElement).disabled).toBe(false));
  fireEvent.change(capacity, { target: { value: "21" } });
  expect((capacity as HTMLInputElement).value).toBe("21");
});

it("shows an actionable message when the database refuses an occupied-seat reduction", async () => {
  mocks.getSessionLineup.mockResolvedValue({
    lineup: { enabled: false, teamCount: 2, formation: "2-3-1", teams: [] },
  });
  mocks.updateSessionFields.mockRejectedValue(new Error("CAPACITY_BELOW_OCCUPIED"));
  renderGenericEditor("Football");

  const capacity = await screen.findByRole("spinbutton", { name: "Capacity" });
  fireEvent.change(capacity, { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(toast.error).toHaveBeenCalledWith(
      "Couldn't update the session",
      expect.objectContaining({ description: expect.stringMatching(/joined or attended/i) }),
    ),
  );
});
