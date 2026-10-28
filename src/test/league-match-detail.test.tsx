/**
 * Spec 024 T019 + T020 (FR-009, FR-010, FR-011, FR-013, FR-034, SC-002).
 * Match detail: confirmed score, goal timeline, MVP line, lineups.
 * Pending results never show a score or a timeline.
 */
import { describe, expect, it, afterEach } from "vitest";
import { readFileSync } from "node:fs";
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

// Spec 024 T037 (US5, FR-012): public match media. Pasted links only; no embeds; visible to guests.
describe("MatchDetail — public media links (T037, FR-012)", () => {
  const media = [
    { kind: "full_match" as const, url: "https://www.youtube.com/watch?v=full1", label: "Full match" },
    { kind: "veo" as const, url: "https://youtu.be/veo1", label: "Veo angle" },
    { kind: "gallery" as const, url: "https://photos.app.goo.gl/album1", label: "Match photos" },
  ];

  it("shows Full Match, Veo and Gallery as external links that open in a new tab safely", () => {
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} media={media} />);
    const region = screen.getByRole("region", { name: /match media/i });
    const links = within(region).getAllByRole("link");
    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
    expect(within(region).getByRole("link", { name: /Full Match/ })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=full1",
    );
    expect(within(region).getByRole("link", { name: /Veo/ })).toHaveAttribute("href", "https://youtu.be/veo1");
    expect(within(region).getByRole("link", { name: /Gallery/ })).toHaveAttribute(
      "href",
      "https://photos.app.goo.gl/album1",
    );
  });

  it("hides the media section when there are no links", () => {
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} media={[]} />);
    expect(screen.queryByRole("region", { name: /match media/i })).toBeNull();
  });

  it("hides the media section when no media prop is passed", () => {
    render(<MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} />);
    expect(screen.queryByRole("region", { name: /match media/i })).toBeNull();
  });

  it("renders no embedded player or frame, only links", () => {
    const { container } = render(
      <MatchDetail fixture={confirmed} state="ready" events={events} squads={[]} media={media} />,
    );
    expect(container.querySelector("iframe, video, embed, object")).toBeNull();
  });

  it("still shows the links to a signed-out visitor, because the public read is open to guests", () => {
    render(<MatchDetail fixture={confirmed} state="signed_out" events={[]} squads={[]} media={media} />);
    const region = screen.getByRole("region", { name: /match media/i });
    expect(within(region).getAllByRole("link")).toHaveLength(3);
  });
});

describe("T037 the public fixture panel loads published media", () => {
  it("calls list_public_league_fixture_media with the fixture id and passes the rows to MatchDetail", () => {
    const src = readFileSync("src/routes/leagues.$leagueId.tsx", "utf8");
    expect(src).toContain("list_public_league_fixture_media");
    expect(src).toMatch(/p_fixture_id:\s*fixture\.id/);
    expect(src).toMatch(/<MatchDetail[\s\S]{0,1200}?media=\{/);
  });
});

describe("T028 the public fixtures list names a void match", () => {
  it("renders the Void label for status=void in FixturesTab", () => {
    const src = readFileSync("src/routes/leagues.$leagueId.tsx", "utf8");
    expect(src).toMatch(/f\.status === "void"[\s\S]{0,80}?"Void"/);
  });
});
