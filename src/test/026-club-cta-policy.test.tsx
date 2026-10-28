/**
 * 026 / N1 — T010 and T013.
 *
 * T010: the owner's switch `clubs_may_create_leagues` decides whether a CLUB
 * admin sees "Launch a league" and "Run a tournament". While it is OFF they see
 * the "Enter a league" path only; ILWIR staff keep the controls because they
 * run the review queue those club-created leagues land in.
 *
 * T013: the page used "club", "team" and "league" as if they were the same
 * thing. The explainer states the chain once, in every locale the app ships.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({ flagOn: false }));

vi.mock("@/lib/feature-flags", () => ({
  useFeatureFlag: () => ({
    key: "clubs_may_create_leagues",
    enabled: state.flagOn,
    source: "test",
  }),
}));

vi.mock("@tanstack/react-router", () => ({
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
}));

import { Competitions } from "@/components/clubs/detail/Competitions";
import { clubsCopy } from "@/lib/i18n/domains/clubs";

afterEach(() => {
  cleanup();
  state.flagOn = false;
});

function renderClub(props: { authority: "owner" | "member" | "visitor"; isIlwirStaff?: boolean }) {
  return render(
    <Competitions
      clubId="club-1"
      clubName="Falcon Club"
      tournaments={[]}
      leagues={[]}
      teams={[]}
      tournamentsState="ready"
      leaguesState="ready"
      authority={props.authority}
      isIlwirStaff={props.isIlwirStaff}
    />,
  );
}

describe("T010 — who may create a league or tournament from a club", () => {
  it("hides both create controls from a club admin while the switch is OFF", () => {
    renderClub({ authority: "owner" });

    expect(screen.queryByTestId("club-organiser-controls")).toBeNull();
    expect(screen.queryByTestId("club-create-league-link")).toBeNull();
    expect(screen.queryByTestId("club-create-tournament-link")).toBeNull();
    expect(screen.queryByTestId("club-empty-create-league-link")).toBeNull();
    expect(screen.queryByTestId("club-empty-create-tournament-link")).toBeNull();
    expect(screen.queryByTestId("club-empty-create-league-inline")).toBeNull();
    expect(screen.queryByTestId("club-empty-create-tournament-inline")).toBeNull();
  });

  it("still offers the enter-a-league path, so the club is not stuck", () => {
    renderClub({ authority: "owner" });

    expect(screen.getByTestId("club-join-league-action")).toBeInTheDocument();
    expect(screen.getByTestId("club-league-join-affordance")).toBeInTheDocument();
  });

  it("shows both controls to ILWIR staff even while the switch is OFF", () => {
    renderClub({ authority: "owner", isIlwirStaff: true });

    expect(screen.getByTestId("club-organiser-controls")).toBeInTheDocument();
    expect(screen.getByTestId("club-create-league-link")).toBeInTheDocument();
    expect(screen.getByTestId("club-create-tournament-link")).toBeInTheDocument();
  });

  it("shows both controls to a club admin once the switch is ON", () => {
    state.flagOn = true;
    renderClub({ authority: "owner" });

    expect(screen.getByTestId("club-organiser-controls")).toBeInTheDocument();
    expect(screen.getByTestId("club-create-league-link")).toBeInTheDocument();
    expect(screen.getByTestId("club-create-tournament-link")).toBeInTheDocument();
  });

  it("never shows them to a plain member, whatever the switch says", () => {
    state.flagOn = true;
    renderClub({ authority: "member" });

    expect(screen.queryByTestId("club-organiser-controls")).toBeNull();
    expect(screen.queryByTestId("club-create-league-link")).toBeNull();
  });
});

describe("T013 — the club → team → league explainer", () => {
  it("renders both lines on the enter-a-league card", () => {
    renderClub({ authority: "member" });

    expect(screen.getByTestId("club-competition-flow-title")).toHaveTextContent(
      "Your club creates a team. The team enters an ILWIR league.",
    );
    expect(screen.getByTestId("club-competition-flow-body")).toHaveTextContent(
      "The club is the home. The team is the squad that plays.",
    );
  });

  it("ships both keys in all seven locales, none empty", () => {
    const locales = Object.keys(clubsCopy) as (keyof typeof clubsCopy)[];
    expect(locales).toHaveLength(7);

    for (const locale of locales) {
      const dict = clubsCopy[locale] as Record<string, string>;
      expect(dict["clubs.competitions.flowTitle"], `${locale} title`).toBeTruthy();
      expect(dict["clubs.competitions.flowBody"], `${locale} body`).toBeTruthy();
      expect(dict["clubs.competitions.flowTitle"]!.trim().length).toBeGreaterThan(10);
    }
  });

  it("does not leave a non-English locale carrying the English sentence", () => {
    const en = (clubsCopy.en as Record<string, string>)["clubs.competitions.flowTitle"];
    for (const locale of Object.keys(clubsCopy) as (keyof typeof clubsCopy)[]) {
      if (locale === "en") continue;
      const value = (clubsCopy[locale] as Record<string, string>)["clubs.competitions.flowTitle"];
      expect(value, `${locale} is untranslated`).not.toBe(en);
    }
  });
});
