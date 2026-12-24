/** @vitest-environment happy-dom */
/**
 * Regressions from the 24 Dec 2026 multi-account E2E:
 *
 *  1. Opening a cancelled session as a signed-in non-host showed the
 *     "Temporary problem" card with TRY AGAIN before the "This session isn't
 *     here" card. RLS hides a cancelled row from non-hosts, so the detail read
 *     answers NOT_FOUND — an expected state, not a failure.
 *  2. Manage session still offered "Cancel session" on an already-cancelled
 *     session and the submit failed with "Please try again."
 *  3. The RSVP audit trail said "No RSVP activity yet." for a session where a
 *     player joined and left: join/leave never wrote a session_change_log row,
 *     so the trail is now derived from session_participants.
 */
import React from "react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, screen } from "@testing-library/react";
import { ManageSessionSheet } from "@/components/sessions/ManageSessionSheet";
import type { SessionLite } from "@/components/sessions/manage-session-types";
import { classifySessionDetail, type ClassifySessionDetailInput } from "@/lib/session-detail-state";
import { deriveParticipantAuditEntries } from "@/lib/rsvp-audit-derive";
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
  cancelSessionWithBroadcast: vi.fn(),
  noopServerFn: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createIsomorphicFn: () => {
    const iso = Object.assign(() => null, {
      client: (_fn: unknown): unknown => iso,
      server: (_fn: unknown): unknown => iso,
    });
    return iso;
  },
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
  cancelSessionWithBroadcast: mocks.cancelSessionWithBroadcast,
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

function sessionWith(over: Partial<SessionLite> = {}): SessionLite {
  return {
    id: "session-cancelled-24dec",
    title: "Pally multi-account test",
    description: null,
    start_at: "2026-12-25T12:00:00.000Z",
    end_at: null,
    venue_name: null,
    venue_address: null,
    venue_type: "outdoor",
    capacity: 20,
    fee_cents: 0,
    currency: "MYR",
    min_skill: null,
    status: "scheduled",
    sport_name: "Futsal",
    ...over,
  };
}

function renderSheet(session: SessionLite, focusView?: "cancel") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderInLocale(
    <QueryClientProvider client={queryClient}>
      <ManageSessionSheet open onClose={vi.fn()} session={session} focusView={focusView} />
    </QueryClientProvider>,
    "en",
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getSessionEditableExtras.mockResolvedValue({
    game_template: null,
    play_format: "5v5",
    min_games_per_team: null,
    include_host: true,
    sport_settings: {},
  });
  mocks.getSessionLineup.mockResolvedValue({ lineup: { enabled: false } });
  mocks.getSessionPrivateLinks.mockResolvedValue({ ok: true, whatsappUrl: null });
  mocks.getSessionDeleteEligibility.mockResolvedValue({ deletable: false });
  mocks.noopServerFn.mockResolvedValue({ entries: [] });
  mocks.cancelSessionWithBroadcast.mockResolvedValue({ ok: true });
});

afterEach(cleanup);

describe("1. cancelled session is an expected state, not a server error", () => {
  const base: ClassifySessionDetailInput = {
    isLoading: false,
    isError: false,
    error: null,
    payload: undefined,
    hasLastGood: false,
    missStreak: 0,
    online: true,
    msSinceMount: 500,
  };

  it("a NOT_FOUND (cancelled/missing) answer settles to NOT_FOUND at once, never the retry card", () => {
    for (const missStreak of [0, 1, 2, 5]) {
      for (const isLoading of [true, false]) {
        for (const msSinceMount of [500, 11_000]) {
          const s = classifySessionDetail({
            ...base,
            isLoading,
            missStreak,
            msSinceMount,
            payload: { session: null, error: "NOT_FOUND" },
          });
          expect(s.kind).toBe("NOT_FOUND");
        }
      }
    }
  });

  it("real failures still surface as retryable", () => {
    expect(
      classifySessionDetail({ ...base, payload: { session: null, error: "QUERY_FAILED" } }).kind,
    ).toBe("RETRYABLE_ERROR");
    expect(
      classifySessionDetail({ ...base, isError: true, error: new Error("boom") }).kind,
    ).toBe("RETRYABLE_ERROR");
  });

  it("the route checks the loader's cancellation probe before any recovery error card", () => {
    const route = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(route).toContain("const sessionIsCancelled = createServerFn");
    expect(route).toContain("cancelled: cancelled === true");
    expect(route).toContain("const loaderCancelled =");
    const gate = route.indexOf('if (loaderCancelled && detailState.kind !== "LOADING")');
    const errorCard = route.indexOf('return (\n          <SessionDetailRecovery\n            kind="RETRYABLE_ERROR"');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(errorCard);
  });
});

describe("2. Manage session on a cancelled session", () => {
  it("does not offer Cancel session on an already-cancelled session", async () => {
    renderSheet(sessionWith({ status: "cancelled" }));
    await screen.findByText("Edit session");
    expect(screen.queryByText("Cancel session")).toBeNull();
  });

  it("still offers Cancel session on a live session", async () => {
    renderSheet(sessionWith({ status: "scheduled" }));
    await screen.findByText("Edit session");
    expect(screen.getByText("Cancel session")).toBeTruthy();
  });

  it("never opens the cancel form for a cancelled session, even when asked to focus it", async () => {
    renderSheet(sessionWith({ status: "cancelled" }), "cancel");
    await screen.findByText("Edit session");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText("Cancel session")).toBeNull();
  });
});

describe("3. RSVP audit trail derives join/leave from session_participants", () => {
  it("shows join and leave for the 24 Dec session where a player joined then left", () => {
    const entries = deriveParticipantAuditEntries(
      [
        {
          id: "p-host",
          user_id: "87e100d4-84a1-41eb-baf4-900290ab64dc",
          status: "joined",
          joined_at: "2026-12-23T18:21:38.9992+00:00",
        },
        {
          id: "p-left",
          user_id: "7f1b449a-5ec1-44c4-9463-166688d84e8a",
          status: "left",
          joined_at: "2026-12-23T18:25:00.737257+00:00",
        },
      ],
      [],
    );
    expect(entries).toHaveLength(3);
    const joined = entries.filter((e) => e.new_value === "in");
    expect(joined).toHaveLength(2);
    const left = entries.find((e) => e.new_value === "out");
    expect(left).toBeTruthy();
    expect(left!.actor_id).toBe("7f1b449a-5ec1-44c4-9463-166688d84e8a");
    expect(left!.prev_value).toBe("in");
    expect(left!.summary).toBe("Left the session");
    // All entries are renderable by the trail (field must be "rsvp")
    for (const e of entries) expect(e.field).toBe("rsvp");
  });

  it("a participant with a logged rsvp event gets no derived duplicate", () => {
    const entries = deriveParticipantAuditEntries(
      [
        { id: "p1", user_id: "u1", status: "joined", joined_at: "2026-12-23T18:21:00+00:00" },
        { id: "p2", user_id: "u2", status: "joined", joined_at: "2026-12-23T18:22:00+00:00" },
      ],
      ["u1"],
    );
    expect(entries.map((e) => e.actor_id)).toEqual(["u2"]);
  });

  it("skips rows with no joined_at and leaves unknown statuses out", () => {
    const entries = deriveParticipantAuditEntries(
      [
        { id: "p1", user_id: "u1", status: "joined", joined_at: null },
        { id: "p2", user_id: "u2", status: "no_show", joined_at: "2026-12-23T18:22:00+00:00" },
      ],
      [],
    );
    expect(entries).toEqual([]);
  });
});
