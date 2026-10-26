// @vitest-environment happy-dom
/**
 * Spec 023 T13 (FR-016) + T17 — lineup pitch, team tabs, and the guest preview.
 *
 * Pure presentation: props in, callbacks out. No server data is fetched here.
 */
import { describe, it, expect, afterEach, vi } from "vitest";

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
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LineupPitch } from "@/components/lineup/LineupPitch";
import { LineupTeamTabs } from "@/components/lineup/LineupTeamTabs";
import type { LineupSpot, LineupView, LineupTeam } from "@/components/lineup/types";
import { PublicSessionPreview } from "@/components/sessions/PublicSessionPreview";

vi.mock("@tanstack/react-router", () => ({
  Link: () => null,
  useNavigate: () => () => {},
}));
vi.mock("@/components/InstalledAppBanner", () => ({ InstalledAppBanner: () => null }));
vi.mock("@/components/seo/InternalLinkGraph", () => ({
  InternalLinkGraph: () => null,
  buildGraphHubs: () => [],
}));
vi.mock("@/components/seo/PageLocaleSwitcher", () => ({ PageLocaleSwitcher: () => null }));

afterEach(() => cleanup());

const TEAMS2: LineupTeam[] = [
  { index: 0, name: "Team Green", color: "green" },
  { index: 1, name: "Team Gold", color: "gold" },
];

const SUB = (name: string): LineupSpot => ({
  teamIndex: 0,
  slot: "SUB",
  userId: `sub-${name}`,
  displayName: name,
  tick: { symbol: "⏳", label: "Awaiting payment" },
});

/** Futsal 5v5 (formation "1-2-1"): GK, FIXO, ALA, ALA2, PIVO. */
function lineup(over: Partial<LineupView> = {}): LineupView {
  return {
    sessionId: "sess-1",
    enabled: true,
    sport: "Futsal",
    format: "5v5",
    teamCount: 2,
    formation: "1-2-1",
    teams: TEAMS2,
    positionLimits: { SUB: 2 },
    spots: [
      {
        teamIndex: 0,
        slot: "GK",
        userId: "u1",
        displayName: "Ahmad",
        tick: { symbol: "✅", label: "Paid" },
      },
      {
        teamIndex: 0,
        slot: "ALA",
        userId: "u2",
        displayName: "Bilal",
        tick: { symbol: "⏳", label: "Awaiting payment" },
      },
    ],
    mySpot: null,
    canEdit: true,
    ...over,
  };
}

const FUTSAL = { sport: "Futsal", format: "5v5" } as const;

describe("T13 — LineupPitch geometry and slots", () => {
  it("futsal 5v5 draws exactly 5 pitch slots (GK + 1-2-1)", () => {
    const { container } = render(
      <LineupPitch view={lineup()} teamIndex={0} mode="view" {...FUTSAL} />,
    );
    expect(container.querySelectorAll("[data-pitch-slot]")).toHaveLength(5);
  });

  it("shows a filled slot as name + tick label, and an empty slot as Open", () => {
    render(<LineupPitch view={lineup()} teamIndex={0} mode="view" {...FUTSAL} />);
    const list = screen.getByRole("list", { name: /lineup/i });
    expect(within(list).getByText(/Ahmad/)).toBeInTheDocument();
    expect(within(list).getByText(/Ahmad.*✅.*Paid/)).toBeInTheDocument();
    expect(within(list).getByText(/Bilal.*⏳.*Awaiting payment/)).toBeInTheDocument();
    // FIXO, ALA2 and PIVO are empty pitch slots; the two bench spots (cap 2) are open too.
    expect(within(list).getAllByText(/^Slot .* — open$/)).toHaveLength(3);
    expect(within(list).getAllByText(/^Sub \d+ — open$/)).toHaveLength(2);
  });

  it("marks a full SUB bench disabled in pick mode", () => {
    const view = lineup({
      positionLimits: { SUB: 2 },
      spots: [...lineup().spots, SUB("Hafiz"), SUB("Zul")],
    });
    render(
      <LineupPitch view={view} teamIndex={0} mode="pick" canPick {...FUTSAL} onPick={() => {}} />,
    );
    expect(screen.getByRole("button", { name: /bench full/i })).toBeDisabled();
  });

  it("resolves futsal geometry from the spot keys when sport is absent", () => {
    const { container } = render(
      <LineupPitch
        view={lineup({
          spots: [{ teamIndex: 0, slot: "FIXO", userId: "u9", displayName: "Dani", tick: null }],
        })}
        teamIndex={0}
        mode="view"
      />,
    );
    expect(container.querySelectorAll("[data-pitch-slot]")).toHaveLength(5);
    expect(container.querySelector('[data-pitch-slot="FIXO"]')).not.toBeNull();
  });
});

describe("T13 — accessible list fallback", () => {
  it("lists every pitch slot with a role list, including open slots", () => {
    render(<LineupPitch view={lineup()} teamIndex={0} mode="view" {...FUTSAL} />);
    const list = screen.getByRole("list", { name: /lineup/i });
    // 5 pitch slots, no bench spots shown in this fixture beyond the cap entries.
    expect(within(list).getAllByRole("listitem").length).toBeGreaterThanOrEqual(5);
  });
});

describe("T13 — tap targets and pick mode", () => {
  it("every open pitch slot button has a 44px minimum class", () => {
    const { container } = render(
      <LineupPitch
        view={lineup()}
        teamIndex={0}
        mode="pick"
        canPick
        {...FUTSAL}
        onPick={() => {}}
      />,
    );
    const open = Array.from(
      container.querySelectorAll<HTMLButtonElement>("[data-pitch-slot] button"),
    );
    expect(open.length).toBe(3);
    for (const b of open) {
      expect(b.className).toContain("min-h-11");
      expect(b.className).toContain("min-w-11");
    }
  });

  it("pick mode is off for a guest: no buttons at all", () => {
    render(
      <LineupPitch
        view={lineup()}
        teamIndex={0}
        mode="pick"
        canPick={false}
        {...FUTSAL}
        onPick={() => {}}
      />,
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("calls onPick with the team and the slot key", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(
      <LineupPitch view={lineup()} teamIndex={0} mode="pick" canPick {...FUTSAL} onPick={onPick} />,
    );
    await user.click(screen.getByRole("button", { name: /^pick fixo/i }));
    expect(onPick).toHaveBeenCalledWith(0, "FIXO");
  });

  it("highlights my own spot", () => {
    const { container } = render(
      <LineupPitch
        view={lineup({ mySpot: { teamIndex: 0, slot: "ALA" } })}
        teamIndex={0}
        mode="view"
        {...FUTSAL}
      />,
    );
    expect(container.querySelector('[data-pitch-slot="ALA"]')?.getAttribute("data-mine")).toBe(
      "true",
    );
  });
});

describe("T13 — LineupTeamTabs", () => {
  const FOUR: LineupTeam[] = [
    { index: 0, name: "Team Green", color: "green" },
    { index: 1, name: "Team Gold", color: "gold" },
    { index: 2, name: "Team White", color: "white" },
    { index: 3, name: "Team Graphite", color: "graphite" },
  ];

  it("renders one tab per team for four teams, with aria-selected on the active one", () => {
    render(<LineupTeamTabs teams={FOUR} active={0} onChange={() => {}} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(4);
    expect(tabs[0]).toHaveAttribute("aria-selected", "true");
    expect(tabs[1]).toHaveAttribute("aria-selected", "false");
  });

  it("uses roving tabindex and moves with the arrow keys", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<LineupTeamTabs teams={FOUR} active={0} onChange={onChange} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs[0]).toHaveAttribute("tabindex", "0");
    expect(tabs[1]).toHaveAttribute("tabindex", "-1");

    tabs[0].focus();
    await user.keyboard("{ArrowRight}");
    expect(onChange).toHaveBeenLastCalledWith(1);
    expect(document.activeElement).toBe(tabs[1]);

    await user.keyboard("{End}");
    expect(onChange).toHaveBeenLastCalledWith(3);
  });
});

describe("T17 — guest preview shows a read-only lineup", () => {
  const DATA = {
    title: "Friday Futsal",
    description: null,
    venueName: "KL Arena",
    startAt: "2026-11-06T12:00:00Z",
    capacity: 10,
    feeCents: 0,
    currency: "MYR",
    hostName: "Coach Aziz",
    sportName: "Futsal",
    minSkill: null,
    isPublic: true,
  };

  it("hides player names for a private session and shows Taken instead", () => {
    render(
      <PublicSessionPreview
        data={{ ...DATA, isPublic: false }}
        loading={false}
        redirectPath="/session/friday"
        kind="session"
        lineup={lineup()}
      />,
    );
    expect(screen.getByRole("region", { name: /lineup/i })).toBeInTheDocument();
    expect(screen.queryByText(/Ahmad/)).toBeNull();
    expect(screen.queryByText(/Bilal/)).toBeNull();
    expect(screen.getAllByText("Taken").length).toBeGreaterThan(0);
  });

  it("shows names for a public session", () => {
    render(
      <PublicSessionPreview
        data={DATA}
        loading={false}
        redirectPath="/session/friday"
        kind="session"
        lineup={lineup()}
      />,
    );
    expect(screen.getAllByText(/Ahmad/).length).toBeGreaterThan(0);
  });

  it("renders nothing when the lineup is absent", () => {
    render(
      <PublicSessionPreview
        data={DATA}
        loading={false}
        redirectPath="/session/friday"
        kind="session"
      />,
    );
    expect(screen.queryByRole("region", { name: /lineup/i })).toBeNull();
  });

  it("renders nothing when the lineup is disabled", () => {
    render(
      <PublicSessionPreview
        data={DATA}
        loading={false}
        redirectPath="/session/friday"
        kind="session"
        lineup={lineup({ enabled: false })}
      />,
    );
    expect(screen.queryByRole("region", { name: /lineup/i })).toBeNull();
  });
});
