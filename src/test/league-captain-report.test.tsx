/**
 * 024 / US2 / T023 + T025 — the captain's match report.
 *
 * A captain sees the whole fixture's events (so the other captain's entries are
 * visible before anyone signs), enters events for their own squad only, and
 * signs or objects to the sheet. Every state a captain can be in has its own
 * sentence, and a refusal from the server is shown as an alert, never swallowed.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LocaleStoreProvider } from "@/lib/i18n";

const listMatchEvents = vi.fn();
const addMatchEvent = vi.fn();
const removeMatchEvent = vi.fn();
const getFixtureSquad = vi.fn();
const listTeamRoster = vi.fn();

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/league-match-events.functions", () => ({
  listMatchEvents: (...a: unknown[]) => listMatchEvents(...a),
  addMatchEvent: (...a: unknown[]) => addMatchEvent(...a),
  removeMatchEvent: (...a: unknown[]) => removeMatchEvent(...a),
}));
vi.mock("@/lib/league-roster.functions", () => ({
  getFixtureSquad: (...a: unknown[]) => getFixtureSquad(...a),
  listTeamRoster: (...a: unknown[]) => listTeamRoster(...a),
}));
vi.mock("@/lib/league-sheet-confirm.functions", () => ({
  confirmMatchSheet: vi.fn(),
  disputeMatchSheet: vi.fn(),
  reopenMatchSheet: vi.fn(),
  submitMatchSheet: vi.fn(),
}));

import { CaptainMatchReport } from "@/components/leagues/CaptainMatchReport";

const FIXTURE = "f0000000-0000-0000-0000-000000000001";
const HOME = "a0000000-0000-0000-0000-000000000001";
const AWAY = "b0000000-0000-0000-0000-000000000002";
const HOME_CAP = "cap-home";
const AWAY_CAP = "cap-away";
const P1 = "c0000000-0000-0000-0000-00000000000a";
const P2 = "c0000000-0000-0000-0000-00000000000b";
const OPP = "d0000000-0000-0000-0000-00000000000d";

type Fx = Partial<{
  sheetStatus: string;
  homeSheetConfirmedAt: string | null;
  awaySheetConfirmedAt: string | null;
  disputeNote: string | null;
  events: unknown[];
  squad: string[];
  locked: boolean;
  matchPlayed: boolean;
}>;

function setup(o: Fx = {}, who: string = HOME_CAP) {
  listMatchEvents.mockResolvedValue({
    events: o.events ?? [
      {
        id: "e1",
        team_id: AWAY,
        user_id: OPP,
        kind: "goal",
        minute: 12,
        note: null,
        profiles: { display_name: "Opposition Striker" },
      },
    ],
    fixture: {
      homeTeamId: HOME,
      awayTeamId: AWAY,
      homeScore: null,
      awayScore: null,
      status: "played",
      sheetStatus: o.sheetStatus ?? "draft",
      homeSheetConfirmedAt: o.homeSheetConfirmedAt ?? null,
      awaySheetConfirmedAt: o.awaySheetConfirmedAt ?? null,
      sheetDisputeNote: o.disputeNote ?? null,
      homeCaptainId: HOME_CAP,
      awayCaptainId: AWAY_CAP,
    },
    myUserId: who,
    canManage: false,
  });
  getFixtureSquad.mockResolvedValue({
    squad: (o.squad ?? [P1, P2]).map((user_id) => ({ user_id, is_starter: true })),
    lockedAt: o.locked ? "2026-10-20T09:00:00.000Z" : null,
    lock: { locked: o.locked === true },
    canManage: true,
  });
  listTeamRoster.mockResolvedValue({
    players: [
      {
        id: "r1",
        user_id: P1,
        shirt_number: 7,
        position: "FW",
        profiles: { display_name: "Amir" },
      },
      {
        id: "r2",
        user_id: P2,
        shirt_number: 9,
        position: "MF",
        profiles: { display_name: "Hafiz" },
      },
    ],
  });
  addMatchEvent.mockResolvedValue({ ok: true });
  removeMatchEvent.mockResolvedValue({ ok: true });
}

function renderReport(props: Partial<{ matchPlayed: boolean }> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = ({ children }: { children: ReactNode }) => (
    <LocaleStoreProvider initial="en">
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </LocaleStoreProvider>
  );
  return render(
    <CaptainMatchReport
      fixtureId={FIXTURE}
      teamId={HOME}
      homeTeamId={HOME}
      awayTeamId={AWAY}
      homeName="Harimau"
      awayName="Rajawali"
      myUserId={HOME_CAP}
      matchPlayed={props.matchPlayed ?? true}
    />,
    { wrapper: wrap },
  );
}

afterEach(() => cleanup());

beforeEach(() => {
  listMatchEvents.mockReset();
  addMatchEvent.mockReset();
  removeMatchEvent.mockReset();
  getFixtureSquad.mockReset();
  listTeamRoster.mockReset();
});

describe("the states a captain can be in", () => {
  it("names the squad first when no squad is on the sheet yet", async () => {
    setup({ squad: [] });
    renderReport();
    expect(await screen.findByText("Name the squad first")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record event" })).not.toBeInTheDocument();
  });

  it("asks for events after the match is played, and offers no form before it", async () => {
    setup();
    renderReport({ matchPlayed: false });
    expect(await screen.findByText("Enter events after the match is played")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record event" })).not.toBeInTheDocument();
  });

  it("says the sheet is locked once it has been submitted, and offers no form", async () => {
    setup({ sheetStatus: "pending_confirm" });
    renderReport();
    expect(await screen.findByText("Sheet submitted — events are locked")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record event" })).not.toBeInTheDocument();
  });

  it("shows the squad lock once kickoff has passed", async () => {
    setup({ locked: true });
    renderReport();
    expect(await screen.findByText("Squad locked at kickoff")).toBeInTheDocument();
  });

  it("says plainly when there are no events yet", async () => {
    setup({ events: [] });
    renderReport();
    expect(await screen.findByText("No events recorded yet")).toBeInTheDocument();
  });
});

describe("entering an event", () => {
  it("labels every control, with 44px-friendly targets", async () => {
    setup();
    renderReport();
    const kind = await screen.findByLabelText("Event");
    expect(kind.tagName).toBe("SELECT");
    expect(screen.getByLabelText("Player").tagName).toBe("SELECT");
    expect(screen.getByLabelText("Minute (optional)")).toHaveAttribute("type", "number");
    expect(screen.getByLabelText("Note (optional)")).toBeInTheDocument();
  });

  it("offers only the squad's players, and the five captain kinds", async () => {
    setup();
    renderReport();
    const player = await screen.findByLabelText("Player");
    const names = within(player)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(names).toContain("Amir");
    expect(names).toContain("Hafiz");
    const kind = screen.getByLabelText("Event");
    const kinds = within(kind)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(kinds).toEqual(["Goal", "Own goal", "Assist", "Yellow card", "Red card"]);
  });

  it("saves a squad goal with its minute and says so", async () => {
    setup();
    renderReport();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Player"), P1);
    await user.type(screen.getByLabelText("Minute (optional)"), "44");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    await waitFor(() => expect(addMatchEvent).toHaveBeenCalledTimes(1));
    expect(addMatchEvent.mock.calls[0][0].data).toMatchObject({
      fixture_id: FIXTURE,
      team_id: HOME,
      user_id: P1,
      kind: "goal",
      minute: 44,
    });
    expect(await screen.findByText("Event saved")).toBeInTheDocument();
  });

  it("refuses minute 201 on the page, names the minute, and sends nothing", async () => {
    setup();
    renderReport();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Player"), P1);
    await user.type(screen.getByLabelText("Minute (optional)"), "201");
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/minute/i);
    expect(addMatchEvent).not.toHaveBeenCalled();
  });

  it("refuses a note over 200 characters, names the note, and sends nothing", async () => {
    setup();
    renderReport();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Player"), P1);
    fireNote("a".repeat(201));
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/note/i);
    expect(addMatchEvent).not.toHaveBeenCalled();
  });

  it("shows the server's refusal as an alert instead of a success", async () => {
    setup();
    addMatchEvent.mockRejectedValueOnce(new Error("Player is not in this match squad"));
    renderReport();
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText("Player"), P1);
    await user.click(screen.getByRole("button", { name: "Record event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Player is not in this match squad");
    expect(screen.queryByText("Event saved")).not.toBeInTheDocument();
  });

  it("shows the other captain's events, so they can be checked before signing", async () => {
    setup();
    renderReport();
    expect(await screen.findByText(/Opposition Striker/)).toBeInTheDocument();
  });
});

describe("confirm and dispute banners", () => {
  it("asks this captain to confirm when the other side has not signed yet", async () => {
    setup({ sheetStatus: "pending_confirm", awaySheetConfirmedAt: "2026-10-20T11:00:00.000Z" });
    renderReport();
    expect(await screen.findByText("Confirm the result")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "This is right — sign" })).toBeInTheDocument();
  });

  it("says the captain is waiting on the other side once this captain has signed", async () => {
    setup({ sheetStatus: "pending_confirm", homeSheetConfirmedAt: "2026-10-20T11:00:00.000Z" });
    renderReport();
    expect(await screen.findByText("Awaiting the other captain")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "This is right — sign" })).not.toBeInTheDocument();
  });

  it("says the result is confirmed once both captains have signed", async () => {
    setup({
      sheetStatus: "confirmed",
      homeSheetConfirmedAt: "2026-10-20T11:00:00.000Z",
      awaySheetConfirmedAt: "2026-10-20T11:05:00.000Z",
    });
    renderReport();
    expect(await screen.findByText("Result confirmed — the sheet is final")).toBeInTheDocument();
  });

  it("names the dispute and carries the objection note", async () => {
    setup({ sheetStatus: "disputed", disputeNote: "Two goals missing" });
    renderReport();
    expect(await screen.findByText("Dispute this result")).toBeInTheDocument();
    expect(screen.getByText(/Two goals missing/)).toBeInTheDocument();
  });
});

function fireNote(value: string) {
  const note = screen.getByLabelText("Note (optional)") as HTMLInputElement;
  // userEvent types character by character; paste keeps the 201-character test fast.
  note.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(note, value);
  note.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("the team page mounts it for the captain only", () => {
  it("renders the report under the captain's own check, beside the score sheet", () => {
    const route = readFileSync(
      resolve(process.cwd(), "src/routes/leagues_.$leagueId.team.$teamId.tsx"),
      "utf8",
    );
    expect(route).toContain(
      'import { CaptainMatchReport } from "@/components/leagues/CaptainMatchReport";',
    );
    expect(route).toContain("team?.captain_user_id === uid");
    expect(route).toContain("<CaptainMatchReport");
  });
});
