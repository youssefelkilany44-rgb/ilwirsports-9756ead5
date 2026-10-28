import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Competitions } from "@/components/clubs/detail/Competitions";

// T010: a club owner sees "Launch a league" / "Run a tournament" only while
// the owner's switch `clubs_may_create_leagues` is ON. These suites exercise
// that experience, so the switch is ON here. The OFF case is pinned in
// src/test/026-club-cta-policy.test.tsx.
vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlag: () => ({ key: "clubs_may_create_leagues", enabled: true, source: "test" }),
}));

vi.mock("@tanstack/react-router", () => {
  return {
    Link: ({ children, to, params, search, ...rest }: any) => {
      let href = to;
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          href = href.replace("$" + k, String(v));
        });
      }
      return (
        <a href={href} data-search={JSON.stringify(search)} {...rest}>
          {children}
        </a>
      );
    },
  };
});

describe("Club Competition UI Wiring — T008, T009, T010, T022, T024", () => {
  afterEach(() => {
    cleanup();
  });

  describe("T008: Join affordance vs Organiser controls separation (FR-005)", () => {
    it("renders join affordance and organiser controls in separate containers with distinct visual treatments", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="owner"
        />,
      );

      const joinAffordance = screen.getByTestId("club-league-join-affordance");
      const organiserControls = screen.getByTestId("club-organiser-controls");

      // Assert distinct containers
      expect(joinAffordance).toBeInTheDocument();
      expect(organiserControls).toBeInTheDocument();
      expect(joinAffordance).not.toBe(organiserControls);
      expect(joinAffordance.contains(organiserControls)).toBe(false);
      expect(organiserControls.contains(joinAffordance)).toBe(false);

      // Assert distinct visual styling classes:
      // join affordance has emerald styling; organiser controls has gold styling
      expect(joinAffordance.className).toContain("border-emerald-glow");
      expect(joinAffordance.className).toContain("bg-emerald-glow");
      expect(organiserControls.className).toContain("border-gold");
      expect(organiserControls.className).toContain("bg-gold");
    });
  });

  describe("T009: Bidirectional navigation links (FR-007, SC-004)", () => {
    it("renders navigable link to entered league when team has league_id", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[
            {
              id: "tm-1",
              name: "Falcon Team Alpha",
              status: "confirmed",
              league_id: "league-456",
              league_name: "Premier League",
              season_name: "Season 1",
            },
          ]}
          tournamentsState="ready"
          leaguesState="ready"
          teamsState="ready"
          authority="member"
        />,
      );

      const leagueLink = screen.getByTestId("entered-league-link");
      expect(leagueLink).toBeInTheDocument();
      expect(leagueLink).toHaveAttribute("href", "/leagues/league-456");
      expect(leagueLink.textContent).toContain("Premier League (Season 1)");
    });

    it("negative control: empty teams list renders honest empty state and 0 league links", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          teamsState="ready"
          authority="member"
        />,
      );

      expect(screen.queryByTestId("entered-league-link")).toBeNull();
      expect(screen.getByText("No teams registered yet.")).toBeInTheDocument();
    });
  });

  describe("T010: Per-member competition status (FR-008)", () => {
    it("renders member competition status for a club member", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="member"
        />,
      );

      const memberStatus = screen.getByTestId("member-competition-status");
      expect(memberStatus).toBeInTheDocument();
      expect(memberStatus.textContent).toContain("Eligible to represent club");
    });

    it("renders member competition status for a club owner or admin", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="owner"
        />,
      );

      expect(screen.getByTestId("member-competition-status")).toBeInTheDocument();
    });

    it("negative control: visitor sees ZERO per-member competition status elements", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="visitor"
        />,
      );

      expect(screen.queryByTestId("member-competition-status")).toBeNull();
    });
  });

  describe("T022: Team picker conditional rendering in join flow (FR-017)", () => {
    it("renders team picker when club has more than one team", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[
            { id: "tm-1", name: "Team 1", status: "confirmed" },
            { id: "tm-2", name: "Team 2", status: "confirmed" },
          ]}
          tournamentsState="ready"
          leaguesState="ready"
          teamsState="ready"
          authority="owner"
        />,
      );

      const picker = screen.getByTestId("club-join-team-picker");
      expect(picker).toBeInTheDocument();
      const options = picker.querySelectorAll("option");
      expect(options.length).toBe(2);
      expect(options[0].textContent).toBe("Team 1");
      expect(options[1].textContent).toBe("Team 2");
    });

    it("negative control: single-team club renders NO team picker (FR-017)", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[{ id: "tm-1", name: "Falcon Club", status: "confirmed" }]}
          tournamentsState="ready"
          leaguesState="ready"
          teamsState="ready"
          authority="owner"
        />,
      );

      // A single-team club must render no picker — a picker with one option is a defect
      expect(screen.queryByTestId("club-join-team-picker")).toBeNull();
    });

    it("negative control: zero-team club renders NO team picker", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon Club"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="owner"
        />,
      );

      expect(screen.queryByTestId("club-join-team-picker")).toBeNull();
    });
  });

  describe("T024: Entity grouping and single-team rendering (FR-019)", () => {
    it("renders single-team club as one entity when team name matches club name", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon CC"
          tournaments={[]}
          leagues={[]}
          teams={[{ id: "tm-1", name: "Falcon CC", status: "confirmed" }]}
          tournamentsState="ready"
          leaguesState="ready"
          teamsState="ready"
          authority="member"
        />,
      );

      const entity = screen.getByTestId("club-team-entity");
      expect(entity).toBeInTheDocument();
      expect(entity.textContent).toBe("Falcon CC");
      // Must not be rendered as "Falcon CC · Falcon CC"
      expect(entity.textContent).not.toContain("·");
    });

    it("groups by club first and names the team second when multiple teams or differing name", () => {
      render(
        <Competitions
          clubId="club-1"
          clubName="Falcon CC"
          tournaments={[]}
          leagues={[]}
          teams={[
            { id: "tm-1", name: "Blue Squad", status: "confirmed" },
            { id: "tm-2", name: "Gold Squad", status: "confirmed" },
          ]}
          tournamentsState="ready"
          leaguesState="ready"
          teamsState="ready"
          authority="member"
        />,
      );

      const entities = screen.getAllByTestId("club-team-entity");
      expect(entities.length).toBe(2);
      expect(entities[0].textContent).toBe("Falcon CC · Blue Squad");
      expect(entities[1].textContent).toBe("Falcon CC · Gold Squad");
    });
  });
});
