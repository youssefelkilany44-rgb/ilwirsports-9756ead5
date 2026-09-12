import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Competitions } from "@/components/clubs/detail/Competitions";
import { ClubPrimaryAction } from "@/components/clubs/detail/ClubPrimaryAction";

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
    useNavigate: () => vi.fn(),
  };
});

describe("Club Competition Journey: 1-Tap Creation & Affordances", () => {
  afterEach(() => {
    cleanup();
  });

  describe("Negative control & Owner experience with 0 competitions", () => {
    it("as a club owner with no competitions, provides direct 1-tap header creation link", () => {
      render(
        <ClubPrimaryAction
          clubId="test-club-uuid"
          authority="owner"
        />,
      );

      const headerCreateLink = screen.getByTestId("header-create-competition-link");
      expect(headerCreateLink).toBeInTheDocument();
      expect(headerCreateLink.getAttribute("href")).toBe("/leagues/new");
      expect(headerCreateLink.textContent).toContain("Create competition");
    });

    it("as a club owner with no competitions, empty state provides direct creation buttons", () => {
      render(
        <Competitions
          clubId="test-club-uuid"
          clubName="Test United FC"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="owner"
        />,
      );

      // Direct empty competition admin CTA exists
      const emptyAdminCta = screen.getByTestId("club-empty-competition-admin-cta");
      expect(emptyAdminCta).toBeInTheDocument();
      expect(emptyAdminCta.textContent).toContain("Launch your club's first league or tournament");

      // Verify direct 1-tap links inside empty card
      const leagueLink = screen.getByTestId("club-empty-create-league-link");
      expect(leagueLink).toBeInTheDocument();
      expect(leagueLink.getAttribute("href")).toBe("/leagues/new");

      const tournamentLink = screen.getByTestId("club-empty-create-tournament-link");
      expect(tournamentLink).toBeInTheDocument();
      expect(tournamentLink.getAttribute("href")).toBe("/tournaments/new");

      // Inline empty state creation buttons
      const inlineLeagueLink = screen.getByTestId("club-empty-create-league-inline");
      expect(inlineLeagueLink).toBeInTheDocument();
      expect(inlineLeagueLink.getAttribute("href")).toBe("/leagues/new");

      const inlineTournamentLink = screen.getByTestId("club-empty-create-tournament-inline");
      expect(inlineTournamentLink).toBeInTheDocument();
      expect(inlineTournamentLink.getAttribute("href")).toBe("/tournaments/new");

      // Header creation links
      const headerLeagueLink = screen.getByTestId("club-header-create-league-link");
      expect(headerLeagueLink).toBeInTheDocument();
      expect(headerLeagueLink.getAttribute("href")).toBe("/leagues/new");

      const headerTournamentLink = screen.getByTestId("club-header-create-tournament-link");
      expect(headerTournamentLink).toBeInTheDocument();
      expect(headerTournamentLink.getAttribute("href")).toBe("/tournaments/new");

      // Organiser controls section also carries creation CTA
      const organiserControls = screen.getByTestId("club-organiser-controls");
      expect(organiserControls).toBeInTheDocument();
      const createCta = screen.getByTestId("club-create-competition-cta");
      expect(createCta).toBeInTheDocument();
      expect(createCta.textContent).toContain("Create");
    });

    it("Negative control: regular member sees participation links but CANNOT create competition from club page", () => {
      render(
        <Competitions
          clubId="test-club-uuid"
          clubName="Test United FC"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="member"
        />,
      );

      // Member sees join affordance (participation)
      expect(screen.getByTestId("club-league-join-affordance")).toBeInTheDocument();

      // Member does NOT see admin creation affordances
      expect(screen.queryByTestId("club-empty-competition-admin-cta")).toBeNull();
      expect(screen.queryByTestId("club-organiser-controls")).toBeNull();
      expect(screen.queryByTestId("club-create-competition-cta")).toBeNull();
      expect(screen.queryByTestId("club-header-create-league-link")).toBeNull();
      expect(screen.queryByTestId("club-header-create-tournament-link")).toBeNull();
      expect(screen.queryByTestId("club-empty-create-league-inline")).toBeNull();
      expect(screen.queryByTestId("club-empty-create-tournament-inline")).toBeNull();
    });

    it("Negative control: visitor sees participation links but CANNOT create competition from club page", () => {
      render(
        <Competitions
          clubId="test-club-uuid"
          clubName="Test United FC"
          tournaments={[]}
          leagues={[]}
          teams={[]}
          tournamentsState="ready"
          leaguesState="ready"
          authority="visitor"
        />,
      );

      expect(screen.getByTestId("club-league-join-affordance")).toBeInTheDocument();
      expect(screen.queryByTestId("club-empty-competition-admin-cta")).toBeNull();
      expect(screen.queryByTestId("club-organiser-controls")).toBeNull();
      expect(screen.queryByTestId("club-header-create-league-link")).toBeNull();
      expect(screen.queryByTestId("club-header-create-tournament-link")).toBeNull();
      expect(screen.queryByTestId("club-empty-create-league-inline")).toBeNull();
      expect(screen.queryByTestId("club-empty-create-tournament-inline")).toBeNull();
    });
  });
});
