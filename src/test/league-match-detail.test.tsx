/**
 * Spec 024 T019 + T020 (FR-009, FR-010, FR-011, FR-013, FR-034, SC-002).
 * Match detail: confirmed score, goal timeline, MVP line, lineups.
 * Pending results never show a score or a timeline.
 */
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MatchDetail, type MatchDetailFixture } from "@/components/leagues/MatchDetail";

afterEach(() => cleanup());

const HOME = { id: "t-home", name: "Lions" };
const AWAY = { id: "t-away", name: "Tigers" };

const confirmed: MatchDetailFixture = {
  round: 3,
  home: HOME,
  away: AWAY,
  status: "played",
  sheet_status: "confirmed",
  home_score: 2,
  away_score: 1,
  scheduled_at: "2026-11-02T12:00:00Z",
};

const pending: MatchDetailFixture = {
  ...confirmed,
  sheet_status: "pending_confirm",
  home_score: 4,
  away_score: 3,
};

const events = [
  { team_id: HOME.id, user_id: "u1", kind: "goal" as const, minute: 70, displayName: "Amir" },
  { team_id: AWAY.id, user_id: "u2", kind: "goal" as const, minute: 12, displayName: "Bakar" },
  { team_id: HOME.id, user_id: "u3", kind: "goal" as const, minute: null, displayName: "Hafiz" },
  { team_id: HOME.id, user_id: "u4", kind: "yellow" as const, minute: 30, displayName: "Zul" },
];

describe("MatchDetail — summary (T019)", () => {
  it("shows the confirmed score with FT and the goals ordered by minute, no-minute last", () => {
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} />);
    expect(screen.getByText("2 — 1")).toBeTruthy();
    expect(screen.getByText("FT")).toBeTruthy();

    const timeline = screen.getByRole("list", { name: /goal timeline/i });
    const items = within(timeline)
      .getAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    expect(items[0]).toMatch(/12'.*Bakar/);
    expect(items[1]).toMatch(/70'.*Amir/);
    expect(items[2]).toMatch(/Hafiz/);
    expect(items[2]).not.toMatch(/'/);
  });

  it("hides the score and timeline for a pending result", () => {
    render(<MatchDetail fixture={pending} state="ready" events={events} squads={[]} />);
    expect(screen.getByText(/result awaiting captain confirmation/i)).toBeTruthy();
    expect(screen.queryByText("4 — 3")).toBeNull();
    expect(screen.queryByRole("list", { name: /goal timeline/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Amir|Bakar|Hafiz/);
  });

  it("says no goals are recorded when a confirmed match has none", () => {
    render(
      <MatchDetail
        fixture={{ ...confirmed, home_score: 0, away_score: 0 }}
        state="ready"
        events={[]}
        squads={[]}
      />,
    );
    expect(screen.getByText(/no goals recorded yet/i)).toBeTruthy();
  });

  it("shows the MVP line only when a player of the match is decided", () => {
    const { rerender } = render(
      <MatchDetail
        fixture={confirmed}
        state="ready"
        events={events}
        squads={[]}
        mvp={{ name: "Amir" }}
      />,
    );
    expect(screen.getByText(/player of the match/i).textContent).toMatch(/Amir/);

    rerender(
      <MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} mvp={null} />,
    );
    expect(screen.queryByText(/player of the match/i)).toBeNull();
  });

  it("renders no stats tab, shots or possession", () => {
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} />);
    expect(screen.queryByRole("button", { name: /^stats$/i })).toBeNull();
    expect(document.body.textContent).not.toMatch(/shots|possession/i);
  });

  it("asks a guest to sign in instead of showing an empty timeline", () => {
    render(<MatchDetail fixture={confirmed} state="signed_out" events={[]} squads={[]} />);
    expect(screen.getByText(/sign in to see goals/i)).toBeTruthy();
    expect(screen.queryByText(/no goals recorded yet/i)).toBeNull();
  });
});

describe("MatchDetail — lineups (T020)", () => {
  const squads = [
    { team_id: HOME.id, user_id: "u1", displayName: "Amir", is_starter: true },
    { team_id: HOME.id, user_id: "u9", displayName: "Nabil", is_starter: false },
    { team_id: AWAY.id, user_id: "u2", displayName: "Bakar", is_starter: true },
  ];

  it("lists display names per side on the Lineups tab", async () => {
    const user = userEvent.setup();
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={squads} />);
    await user.click(screen.getByRole("button", { name: /lineups/i }));
    expect(screen.getByText("Amir")).toBeTruthy();
    expect(screen.getByText("Nabil")).toBeTruthy();
    expect(screen.getByText("Bakar")).toBeTruthy();
  });

  it("says no lineup was submitted when the squads are empty", async () => {
    const user = userEvent.setup();
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} />);
    await user.click(screen.getByRole("button", { name: /lineups/i }));
    expect(screen.getByText(/no lineup submitted/i)).toBeTruthy();
  });
});
