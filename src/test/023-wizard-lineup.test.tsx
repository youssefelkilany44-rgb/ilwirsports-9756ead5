/**
 * 023 T16 (FR-011): Teams & lineup block in the create wizard (step 2 Format).
 *
 * Seams:
 * - TeamsLineupStep rendered on its own (defaults, team picker, warning, sport gating).
 * - /sessions/new rendered with its data layer mocked, driven by a saved draft:
 *   the lineup is saved only after createSession succeeds, and a save failure
 *   never fails the create.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  TeamsLineupStep,
  DEFAULT_TEAMS_LINEUP,
  lineupSavePayload,
  lineupSaveFields,
  lineupTeamsPayload,
  whatsappLinkProblem,
} from "@/components/lineup/TeamsLineupStep";
import { getDefaultSportSettings } from "@/lib/sport-settings";

const saveSpy = vi.fn(async (_args: unknown) => ({ ok: true }));
const linkSpy = vi.fn(async (_args: unknown) => ({ ok: true, saved: true }));
const createSpy = vi.fn(async (_args: unknown) => ({
  id: "11111111-1111-4111-8111-111111111111",
  title: "Futsal Night",
}));
const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  message: vi.fn(),
  info: vi.fn(),
}));

vi.mock("@/lib/lineup/lineup.functions", () => ({
  saveSessionLineupSettings: (...args: unknown[]) => saveSpy(...(args as [unknown])),
  getSessionPrivateLinks: vi.fn(async () => ({ ok: true, whatsappUrl: null })),
  setSessionWhatsappLink: (...args: unknown[]) => linkSpy(...(args as [unknown])),
}));

vi.mock("@/lib/sessions.functions", () => ({
  createSession: (...args: unknown[]) => createSpy(...(args as [unknown])),
  getSessionJoinedCount: vi.fn(async () => ({ count: 0 })),
}));

vi.mock("sonner", () => ({ toast: toastMock }));

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    client: () => chain,
    server: () => chain,
    handler: () => async () => undefined,
  };
  return {
    useServerFn: (fn: unknown) => fn,
    createMiddleware: () => chain,
    createServerFn: () => chain,
  };
});

vi.mock("@tanstack/react-router", () => {
  const exports: Record<string, unknown> = {
    createFileRoute: () => (options: unknown) => ({ options }),
    redirect: vi.fn(),
    useNavigate: () => vi.fn(),
    useRouter: () => ({
      navigate: vi.fn(),
      invalidate: vi.fn(),
      preloadRoute: vi.fn(async () => undefined),
    }),
    useLocation: () => ({ pathname: "/sessions/new", search: {}, hash: "" }),
    useSearch: () => ({}),
    useParams: () => ({}),
    Link: ({ children, ...rest }: any) => React.createElement("a", rest, children),
    Outlet: () => null,
  };
  // Any other router export the page touches renders nothing and never throws.
  return new Proxy(exports, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "then") return undefined;
      return () => null;
    },
  });
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
    channel: () => ({ on: () => ({ subscribe: () => ({}) }) }),
    removeChannel: () => {},
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

vi.mock("@/hooks/use-sports-catalog", () => ({
  useSportsCatalog: () => ({ data: [] }),
}));

vi.mock("@/lib/require-auth-client", () => ({
  requireAuthClient: async () => ({}),
  getClientUserId: async () => "user-1",
}));

vi.mock("@/lib/venues.functions", () => ({
  searchVenuesFn: vi.fn(async () => ({ items: [] })),
}));

vi.mock("@/components/membership/HostLimitNudge", () => ({
  HostLimitNudge: () => null,
}));

vi.mock("framer-motion", () => {
  const passthrough = (tag: string) =>
    React.forwardRef<HTMLElement, any>(
      (
        {
          children,
          whileHover,
          whileTap,
          animate,
          initial,
          exit,
          transition,
          variants,
          layout,
          ...rest
        },
        ref,
      ) => React.createElement(tag, { ref, ...rest }, children),
    );
  const motion = new Proxy({}, { get: (_t, k: string) => passthrough(k) });
  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    useReducedMotion: () => true,
  };
});

const DRAFT_KEY = "ilwir:session-wizard-draft:v1";
const SESSION_ID = "11111111-1111-4111-8111-111111111111";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve: (value: T) => resolve(value) };
}

function futsalForm(over: Record<string, unknown> = {}) {
  return {
    title: "Futsal Night",
    title_locked: true,
    sport_id: "sp-futsal",
    sport_name: "Futsal",
    start_at: "2030-11-01T20:30",
    end_at: "2030-11-01T22:00",
    venue_name: "Court 2",
    venue_address: "Bangsar",
    lat: 3.13,
    lng: 101.67,
    capacity: 16,
    fee_mode: "free",
    play_format: "5v5",
    sport_settings: getDefaultSportSettings("Futsal"),
    ...over,
  };
}

function seedDraft(step: number, form: Record<string, unknown>) {
  window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ step, form }));
}

async function renderWizard() {
  const { Route } = await import("@/routes/sessions.new");
  const Page = (Route as any).options.component as React.ComponentType;
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <Page />
    </QueryClientProvider>,
  );
}

beforeAll(() => {
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
});

beforeEach(() => {
  window.localStorage.clear();
  saveSpy.mockReset();
  saveSpy.mockImplementation(async () => ({ ok: true }));
  linkSpy.mockReset();
  linkSpy.mockImplementation(async () => ({ ok: true, saved: true }));
  createSpy.mockClear();
  toastMock.message.mockClear();
  toastMock.error.mockClear();
  toastMock.success.mockClear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("023 T16 TeamsLineupStep (controlled)", () => {
  it("football 11v11 defaults to 4-3-3 with 2 teams", () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /GK \+ 4-3-3/ }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("button", { name: "2 teams" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByText("2 teams × 11 players = 22 starters · 0 subs")).toBeTruthy();
  });

  it("futsal 5v5 defaults to GK + 1-2-1 and labels it 5 players", () => {
    render(
      <TeamsLineupStep
        sportName="Futsal"
        playFormat="5v5"
        capacity={16}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={vi.fn()}
      />,
    );

    const formation = screen.getByRole("button", { name: /GK \+ 1-2-1/ });
    expect(formation.getAttribute("aria-pressed")).toBe("true");
    expect(formation.textContent).toContain("5 players");
  });

  it("offers 2, 3 and 4 teams for football and for futsal", () => {
    const { unmount } = render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={vi.fn()}
      />,
    );
    for (const n of [2, 3, 4])
      expect(screen.getByRole("button", { name: `${n} teams` })).toBeTruthy();
    unmount();

    render(
      <TeamsLineupStep
        sportName="Futsal"
        playFormat="5v5"
        capacity={16}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={vi.fn()}
      />,
    );
    for (const n of [2, 3, 4])
      expect(screen.getByRole("button", { name: `${n} teams` })).toBeTruthy();
  });

  it("futsal 5v5 x 4 teams with capacity 16 shows a warning and still builds a save payload", () => {
    const value = { ...DEFAULT_TEAMS_LINEUP, teamCount: 4 as const };
    render(
      <TeamsLineupStep
        sportName="Futsal"
        playFormat="5v5"
        capacity={16}
        value={value}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole("status").textContent).toMatch(/some starting spots stay empty/);
    expect(screen.getByText("4 teams × 5 players = 20 starters · 0 subs")).toBeTruthy();
    expect(lineupSavePayload("Futsal", "5v5", value)).toEqual({
      team_count: 4,
      formation: "1-2-1",
    });
  });

  it("badminton renders nothing", () => {
    const { container } = render(
      <TeamsLineupStep
        sportName="Badminton"
        playFormat={null}
        capacity={4}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={vi.fn()}
      />,
    );
    expect(container.innerHTML).toBe("");
    expect(lineupSavePayload("Badminton", null, DEFAULT_TEAMS_LINEUP)).toBeNull();
  });

  it("reports a team-count change through onChange", () => {
    const onChange = vi.fn();
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={33}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "3 teams" }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ teamCount: 3 }));
  });

  it("edit sheet mode stages the canonical capacity and saves it atomically on confirmation", async () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={33}
        saveSessionId={SESSION_ID}
        savedDraft={{ ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 5 }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "3 teams" }));

    expect(saveSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("bench-capacity-preview").textContent).toBe("Capacity: 33 → 48");
    fireEvent.click(screen.getByRole("button", { name: "Save lineup changes" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy.mock.calls[0][0]).toEqual({
      data: {
        session_id: SESSION_ID,
        team_count: 3,
        formation: "4-3-3",
        bench_per_team: 5,
        capacity: 48,
      },
    });
  });

  it("serializes repeated host confirmations and suppresses stale completion UI", async () => {
    const first = deferred<{ ok: boolean }>();
    const second = deferred<{ ok: boolean }>();
    saveSpy.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        saveSessionId={SESSION_ID}
        savedDraft={{ ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 0 }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "More bench players" }));
    fireEvent.click(screen.getByRole("button", { name: "Save lineup changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Save lineup changes" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect((saveSpy.mock.calls[0][0] as any).data.capacity).toBe(24);

    first.resolve({ ok: true });
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "More bench players" }));
    expect(screen.getByTestId("bench-capacity-preview").textContent).toBe("Capacity: 24 → 26");
    fireEvent.click(screen.getByRole("button", { name: "Save lineup changes" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(2));
    expect((saveSpy.mock.calls[1][0] as any).data.capacity).toBe(26);
    second.resolve({ ok: true });
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledTimes(2));
  });

  it("keeps an unsaved host capacity draft visible and offers retry after a failed save", async () => {
    saveSpy
      .mockImplementationOnce(async () => ({ ok: false, message: "Try again" }))
      .mockImplementationOnce(async () => ({ ok: true }));
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        saveSessionId={SESSION_ID}
        savedDraft={{ ...DEFAULT_TEAMS_LINEUP, benchPerTeam: 0 }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "More bench players" }));
    expect(saveSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save lineup changes" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/confirmed lineup is unchanged/i));
    expect(screen.getByTestId("bench-capacity-preview").textContent).toBe("Capacity: 22 → 24");
    fireEvent.click(screen.getByRole("button", { name: "Retry save" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(2));
    expect((saveSpy.mock.calls[1][0] as any).data.capacity).toBe(24);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save lineup changes" })).toBeNull());
    expect(toastMock.success).toHaveBeenCalledTimes(1);
  });
});

describe("023 T16 wizard integration (/sessions/new)", () => {
  it("keeps STEPS at 5 and shows the lineup block on the Format step for futsal", async () => {
    seedDraft(1, futsalForm());
    await renderWizard();

    expect(await screen.findByText(/Step 2 of 5/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Teams & lineup" })).toBeTruthy();
  });

  it("creates with canonical 4-team capacity and splits the fee across the same capacity", async () => {
    seedDraft(
      4,
      futsalForm({
        capacity: 14,
        fee_mode: "split",
        fee_cents: 2400,
        payment_qr_url: "data:image/png;base64,ZmFrZQ==",
        lineup: { enabled: true, teamCount: 4, formationName: null, benchPerTeam: 1 },
      }),
    );
    await renderWizard();

    expect(await screen.findByText(/Step 5 of 5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /create session/i }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(createSpy.mock.invocationCallOrder[0]).toBeLessThan(saveSpy.mock.invocationCallOrder[0]);
    expect((createSpy.mock.calls[0][0] as any).data.capacity).toBe(24);
    expect((createSpy.mock.calls[0][0] as any).data.fee_cents).toBe(100);
    expect(saveSpy.mock.calls[0][0]).toEqual({
      data: {
        session_id: SESSION_ID,
        team_count: 4,
        formation: "1-2-1",
        bench_per_team: 1,
      },
    });
    await waitFor(() => expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull());
  });

  it("a save failure does not fail the create and shows a soft notice", async () => {
    saveSpy.mockImplementation(async () => {
      throw new Error("network down");
    });
    seedDraft(4, futsalForm({ lineup: { enabled: true, teamCount: 2, formationName: null } }));
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(toastMock.message).toHaveBeenCalledWith(expect.stringMatching(/lineup didn't save/)),
    );
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(toastMock.error).not.toHaveBeenCalledWith(expect.stringMatching(/Failed to create/));
    await waitFor(() => expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull());
  });

  it("a rejected save result (ok false) is also a soft notice, not a failed create", async () => {
    saveSpy.mockImplementation(async () => ({ ok: false, code: "X", message: "nope" }));
    seedDraft(4, futsalForm({ lineup: { enabled: true, teamCount: 2, formationName: null } }));
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() =>
      expect(toastMock.message).toHaveBeenCalledWith(expect.stringMatching(/lineup didn't save/)),
    );
    expect(createSpy).toHaveBeenCalledTimes(1);
  });

  it("with the lineup switched off, no lineup save is sent", async () => {
    seedDraft(4, futsalForm({ lineup: { enabled: false, teamCount: 2, formationName: null } }));
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy).not.toHaveBeenCalled();
  });
});

const VALID_LINK = "https://chat.whatsapp.com/ABCDEFGHIJK12";

describe("023 FR-008/FR-011 pure helpers", () => {
  it("lineupSaveFields keeps the sport's fields even when the lineup is off", () => {
    expect(lineupSaveFields("Futsal", "5v5", { ...DEFAULT_TEAMS_LINEUP, enabled: false })).toEqual({
      team_count: 2,
      formation: "1-2-1",
    });
    // The wizard path still sends nothing when off (no settings row = today's app).
    expect(
      lineupSavePayload("Futsal", "5v5", { ...DEFAULT_TEAMS_LINEUP, enabled: false }),
    ).toBeNull();
  });

  it("lineupTeamsPayload sends trimmed names only when a name is typed", () => {
    expect(lineupTeamsPayload({ ...DEFAULT_TEAMS_LINEUP }, 2)).toBeUndefined();
    expect(
      lineupTeamsPayload({ ...DEFAULT_TEAMS_LINEUP, teamNames: ["", "  "] }, 2),
    ).toBeUndefined();
    expect(
      lineupTeamsPayload({ ...DEFAULT_TEAMS_LINEUP, teamNames: ["  Ahmad FC ", ""] }, 2),
    ).toEqual([{ name: "Ahmad FC" }, { name: "" }]);
  });

  it("whatsappLinkProblem accepts blank and a chat.whatsapp.com invite, and explains anything else", () => {
    expect(whatsappLinkProblem("")).toBeNull();
    expect(whatsappLinkProblem("   ")).toBeNull();
    expect(whatsappLinkProblem(VALID_LINK)).toBeNull();
    expect(whatsappLinkProblem("https://example.com/group")).toMatch(/WhatsApp group invite link/);
    expect(whatsappLinkProblem("http://chat.whatsapp.com/ABCDEFGHIJK12")).toMatch(
      /WhatsApp group invite link/,
    );
    expect(whatsappLinkProblem("https://chat.whatsapp.com/short")).toMatch(
      /WhatsApp group invite link/,
    );
  });
});

describe("023 FR-008/FR-011 edit-sheet mode (self-managed)", () => {
  it("turning the lineup off saves enabled:false with the current team count and formation", async () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        saveSessionId={SESSION_ID}
      />,
    );

    fireEvent.click(screen.getByRole("switch"));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy.mock.calls[0][0]).toEqual({
      data: { session_id: SESSION_ID, team_count: 2, formation: "4-3-3", enabled: false },
    });
    expect(screen.queryByRole("button", { name: "3 teams" })).toBeNull();
  });

  it("saves typed team names on blur, trimmed, and skips the save when nothing changed", async () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        saveSessionId={SESSION_ID}
        savedDraft={{ ...DEFAULT_TEAMS_LINEUP, teamNames: ["Team Green", "Team Gold"] }}
      />,
    );

    const first = screen.getByRole("textbox", { name: "Team 1 name" });
    fireEvent.blur(first);
    expect(saveSpy).not.toHaveBeenCalled();

    fireEvent.change(first, { target: { value: "  Ahmad FC  " } });
    fireEvent.blur(first);

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy.mock.calls[0][0]).toEqual({
      data: {
        session_id: SESSION_ID,
        team_count: 2,
        formation: "4-3-3",
        teams: [{ name: "Ahmad FC" }, { name: "Team Gold" }],
      },
    });
  });

  it("limits team names to 24 characters in the input", () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        value={DEFAULT_TEAMS_LINEUP}
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("textbox", { name: "Team 1 name" }).getAttribute("maxlength")).toBe(
      "24",
    );
  });

  it("shows a validation message for a bad WhatsApp link and does not save it", async () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        saveSessionId={SESSION_ID}
      />,
    );

    fireEvent.change(screen.getByLabelText(/WhatsApp group link/i), {
      target: { value: "https://example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/WhatsApp group invite link/);
    expect(linkSpy).not.toHaveBeenCalled();
  });

  it("saves a valid WhatsApp link, and a blank field removes it", async () => {
    render(
      <TeamsLineupStep
        sportName="Football"
        playFormat="11v11"
        capacity={22}
        saveSessionId={SESSION_ID}
      />,
    );

    fireEvent.change(screen.getByLabelText(/WhatsApp group link/i), {
      target: { value: VALID_LINK },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    await waitFor(() => expect(linkSpy).toHaveBeenCalledTimes(1));
    expect(linkSpy.mock.calls[0][0]).toEqual({ data: { session_id: SESSION_ID, url: VALID_LINK } });

    fireEvent.change(screen.getByLabelText(/WhatsApp group link/i), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save link" }));
    await waitFor(() => expect(linkSpy).toHaveBeenCalledTimes(2));
    expect(linkSpy.mock.calls[1][0]).toEqual({ data: { session_id: SESSION_ID, url: null } });
  });
});

describe("023 FR-011 wizard: team names, link and the lineup off switch", () => {
  it("saves the typed team names after create", async () => {
    seedDraft(
      4,
      futsalForm({
        capacity: 10,
        lineup: {
          enabled: true,
          teamCount: 2,
          formationName: null,
          teamNames: ["  Ahmad FC ", ""],
        },
      }),
    );
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(saveSpy.mock.calls[0][0]).toEqual({
      data: {
        session_id: SESSION_ID,
        team_count: 2,
        formation: "1-2-1",
        teams: [{ name: "Ahmad FC" }, { name: "" }],
      },
    });
  });

  it("saves the WhatsApp link after create, even with the lineup off, and never sends a lineup save", async () => {
    seedDraft(
      4,
      futsalForm({
        lineup: { enabled: false, teamCount: 2, formationName: null, whatsappUrl: VALID_LINK },
      }),
    );
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() => expect(linkSpy).toHaveBeenCalledTimes(1));
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(linkSpy.mock.calls[0][0]).toEqual({ data: { session_id: SESSION_ID, url: VALID_LINK } });
    expect(linkSpy.mock.invocationCallOrder[0]).toBeGreaterThan(
      createSpy.mock.invocationCallOrder[0],
    );
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it("does not send a link save when the link is blank", async () => {
    seedDraft(4, futsalForm({ lineup: { enabled: false, teamCount: 2, formationName: null } }));
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(linkSpy).not.toHaveBeenCalled();
  });

  it("a link that fails to save is a soft notice and never fails the create", async () => {
    linkSpy.mockImplementation(async () => {
      throw new Error("network down");
    });
    seedDraft(
      4,
      futsalForm({
        lineup: { enabled: false, teamCount: 2, formationName: null, whatsappUrl: VALID_LINK },
      }),
    );
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() =>
      expect(toastMock.message).toHaveBeenCalledWith(
        expect.stringMatching(/group link didn't save/),
      ),
    );
    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(toastMock.error).not.toHaveBeenCalledWith(expect.stringMatching(/Failed to create/));
  });

  it("an invalid link blocks the create with the validation message and sends nothing", async () => {
    seedDraft(
      4,
      futsalForm({
        lineup: {
          enabled: true,
          teamCount: 2,
          formationName: null,
          whatsappUrl: "https://bit.ly/x",
        },
      }),
    );
    await renderWizard();

    fireEvent.click(await screen.findByRole("button", { name: /create session/i }));

    await waitFor(() =>
      expect(toastMock.error).toHaveBeenCalledWith(
        expect.stringMatching(/WhatsApp group invite link/),
      ),
    );
    expect(createSpy).not.toHaveBeenCalled();
    expect(linkSpy).not.toHaveBeenCalled();
  });
});
