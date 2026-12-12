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
import { LineupPitch, lineupPitchAbbreviation } from "@/components/lineup/LineupPitch";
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
    capacity: 10,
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

  it("keeps confirmed and pending ticks above intact portrait tier rings", () => {
    const { container } = render(<LineupPitch view={lineup()} teamIndex={0} mode="view" {...FUTSAL} onHostTap={() => {}} />);
    const approved = container.querySelector('[data-pitch-slot="GK"] [data-lineup-tick]') as HTMLElement;
    const pending = container.querySelector('[data-pitch-slot="ALA"] [data-lineup-tick]') as HTMLElement;
    expect(approved.dataset.tickStatus).toBe("confirmed");
    expect(pending.dataset.tickStatus).toBe("pending");
    expect(approved.getAttribute("title")).toBe("Paid");
    expect(pending.getAttribute("title")).toBe("Awaiting payment");
    for (const tick of [approved, pending]) {
      expect(tick.className).toContain("z-30");
      expect(tick.className).toContain("pointer-events-none");
      expect(tick.className).toContain("-right-1");
      expect(tick.className).toContain("-top-2");
    }
    expect(approved.closest('[data-pitch-slot]')?.querySelector('button[title^="Move"]')).toBeTruthy();
  });

  it("renders no bench section at zero SUB capacity", () => {
    const { container } = render(
      <LineupPitch view={lineup({ positionLimits: { SUB: 0 } })} teamIndex={0} mode="pick" canPick {...FUTSAL} onPick={() => {}} />,
    );
    expect(container.querySelector("[data-lineup-bench]")).toBeNull();
    expect(container.querySelectorAll("[data-bench-slot]")).toHaveLength(0);
    expect(screen.queryByText(/^Bench(?:\s|$)/i)).not.toBeInTheDocument();
  });

  it("keeps a full SUB bench with its count only in the header", () => {
    const view = lineup({
      positionLimits: { SUB: 2 },
      spots: [...lineup().spots, SUB("Hafiz"), SUB("Zul")],
    });
    const { container } = render(
      <LineupPitch view={view} teamIndex={0} mode="pick" canPick {...FUTSAL} onPick={() => {}} />,
    );
    const bench = container.querySelector("[data-lineup-bench]");
    expect(bench).not.toBeNull();
    if (!bench) throw new Error("Expected a bench section for SUB capacity 2");
    const header = within(bench as HTMLElement).getByText(/^Bench \(2\/2\)$/i);
    expect(header.tagName).toBe("P");
    expect(container.textContent?.match(/\(2\/2\)/g)).toHaveLength(1);
    expect(bench.querySelectorAll('[data-bench-slot][data-state="filled"]')).toHaveLength(2);
    expect(bench.querySelectorAll('[data-bench-slot][data-state="open"]')).toHaveLength(0);
    expect(screen.queryByText(/bench full/i)).not.toBeInTheDocument();
  });

  it("keeps available SUB slots with their count only in the header", () => {
    const { container } = render(
      <LineupPitch view={lineup({ positionLimits: { SUB: 4 }, spots: [...lineup().spots, SUB("Hafiz"), SUB("Zul")] })} teamIndex={0} mode="pick" canPick {...FUTSAL} onPick={() => {}} />,
    );
    const bench = container.querySelector("[data-lineup-bench]");
    expect(bench).not.toBeNull();
    if (!bench) throw new Error("Expected a bench section for SUB capacity 4");
    const header = within(bench as HTMLElement).getByText(/^Bench \(2\/4\)$/i);
    expect(header.tagName).toBe("P");
    expect(container.textContent?.match(/\(2\/4\)/g)).toHaveLength(1);
    expect(bench.querySelectorAll('[data-bench-slot][data-state="filled"]')).toHaveLength(2);
    expect(bench.querySelectorAll('button[data-bench-slot][data-state="open"]')).toHaveLength(2);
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

describe("033 Phase A — futsal abbreviations and chosen spot", () => {
  it("normalizes case and retains the ALA slot key and full position title", () => {
    expect(lineupPitchAbbreviation("futsal", "ALA", "Ala")).toBe("LW");
    expect(lineupPitchAbbreviation("FUTSAL", "ALA2", "Ala")).toBe("RW");
    expect(lineupPitchAbbreviation(null, "ALA", "Ala")).toBe("LW");
    const { container } = render(<LineupPitch view={lineup({ sport: "futsal", spots: [] })} teamIndex={0} mode="pick" canPick onPick={() => {}} />);
    const slot = container.querySelector('[data-pitch-slot="ALA"]');
    expect(slot).toBeTruthy();
    expect(slot?.textContent).toContain("LW");
    expect(slot?.querySelector("[title]")?.getAttribute("title")).toBeTruthy();
  });
  it("shows ST/LW/RW/DF/GK while preserving stable lineup slot keys", () => {
    const { container } = render(<LineupPitch view={lineup({ spots: [] })} teamIndex={0} mode="pick" canPick {...FUTSAL} onPick={() => {}} />);
    const labels = (["GK", "FIXO", "ALA", "ALA2", "PIVO"] as const).map((key) =>
      container.querySelector(`[data-pitch-slot="${key}"]`)?.textContent,
    );
    expect(labels).toEqual(expect.arrayContaining([expect.stringContaining("GK"), expect.stringContaining("DF"), expect.stringContaining("LW"), expect.stringContaining("RW"), expect.stringContaining("ST")]));
    expect(container.querySelector('[data-pitch-slot="PIVO"]')?.textContent).not.toContain("Pivot");
    expect(screen.getByRole("button", { name: "Pick Striker in Team Green" })).toBeInTheDocument();
  });

  it("shows a clear, reversible emerald selection without writing a server spot", () => {
    const onPick = vi.fn();
    const { container } = render(
      <LineupPitch view={lineup({ spots: [] })} teamIndex={0} mode="pick" canPick {...FUTSAL} selected={{ teamIndex: 0, slot: "FIXO" }} onPick={onPick} />,
    );
    const selected = container.querySelector('[data-pitch-slot="FIXO"]') as HTMLElement;
    expect(selected.dataset.selected).toBe("true");
    expect(within(selected).getByRole("button")).toHaveAttribute("aria-pressed", "true");
    expect(selected.textContent).toContain("✓");
    expect(onPick).not.toHaveBeenCalled();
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
    // The slot is announced by its position name, not its formation code.
    await user.click(screen.getByRole("button", { name: /^pick defender/i }));
    expect(onPick).toHaveBeenCalledWith(0, "FIXO");
  });

  it("highlights my own spot with a true circular wrapper, not an orphaned inline span", () => {
    const { container } = render(
      <LineupPitch
        view={lineup({ mySpot: { teamIndex: 0, slot: "ALA" } })}
        teamIndex={0}
        mode="view"
        {...FUTSAL}
      />,
    );
    const own = container.querySelector('[data-pitch-slot="ALA"]');
    expect(own?.getAttribute("data-mine")).toBe("true");
    const ring = own?.querySelector("[data-my-player-ring]");
    expect(ring?.tagName).toBe("DIV");
    expect(ring?.className).toContain("inline-grid");
    expect(ring?.className).toContain("rounded-full");
    expect(ring?.querySelector(".rounded-full")).toBeTruthy();
    // Status is a sibling over the portrait, not a child flattened by HTML parsing.
    expect(own?.querySelector("[data-lineup-tick]")).toBeTruthy();
    expect(ring?.contains(own?.querySelector("[data-lineup-tick]") ?? null)).toBe(false);
    expect(own?.querySelector('[data-pitch-slot]')).toBeNull();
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
  it("shows verified server preview facts before the second request completes", () => {
    render(
      <PublicSessionPreview
        data={null}
        loading
        initialPreview={{
          title: "Rsx 9pm to 11pm",
          sportName: "Futsal",
          venueName: "Wangsa Walk Mall",
          startAt: "2026-11-11T13:00:00Z",
        }}
        redirectPath="/join/rsx-9pm-to-11pm"
        kind="join"
      />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Rsx 9pm to 11pm");
    expect(screen.getByText("Wangsa Walk Mall")).toBeInTheDocument();
    expect(screen.getByText("Futsal")).toBeInTheDocument();
    expect(screen.queryByText(/Up to 15 players/)).not.toBeInTheDocument();
    expect(screen.queryByText(/MYR 5\.00/)).not.toBeInTheDocument();
  });

  it("retains the loading label when the server could not establish preview facts", () => {
    render(
      <PublicSessionPreview
        data={null}
        loading
        redirectPath="/join/unknown"
        kind="join"
      />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Loading session…");
  });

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

// ---------------------------------------------------------------------------
// 023 LINEUP-PREMIUM: avatar badges in tier rings, initials fallback, guest
// anonymity, the viewer's own spot as a tappable badge, and reduced motion.
// ---------------------------------------------------------------------------
describe("023 LINEUP-PREMIUM pitch: avatar badges, tier rings and my spot", () => {
  function slotOf(container: HTMLElement, key: string): HTMLElement {
    const el = container.querySelector(`[data-pitch-slot="${key}"]`);
    if (!el) throw new Error(`slot ${key} not rendered`);
    return el as HTMLElement;
  }

  it("a filled slot shows the player's photo inside their membership tier ring", () => {
    const view = lineup({
      spots: [
        {
          teamIndex: 0,
          slot: "GK",
          userId: "u1",
          displayName: "Amir",
          tick: { symbol: "✅", label: "Paid" },
          avatarUrl: "https://cdn.example.test/amir.jpg",
          tier: "elite",
        },
      ],
    });
    const { container } = render(<LineupPitch view={view} teamIndex={0} mode="view" />);
    const slot = slotOf(container, "GK");
    // SmartImage renders the photo with the player's name as alt; the name text below carries it for AT.
    const photo = slot.querySelector("img");
    expect(photo).not.toBeNull();
    expect(photo?.getAttribute("alt")).toBe("Amir");
    expect(photo?.getAttribute("src") ?? "").toContain("amir.jpg");
    expect(within(slot).getByLabelText("Elite member")).toBeInTheDocument();
  });

  it("with no photo, the badge falls back to the player's initial inside the tier ring", () => {
    const view = lineup({
      spots: [
        {
          teamIndex: 0,
          slot: "GK",
          userId: "u1",
          displayName: "Amir",
          tick: null,
          avatarUrl: null,
          tier: "pro",
        },
      ],
    });
    const { container } = render(<LineupPitch view={view} teamIndex={0} mode="view" />);
    const slot = slotOf(container, "GK");
    expect(within(slot).queryByRole("img")).toBeNull();
    expect(slot.textContent).toContain("A");
  });

  it("the tier ring follows the stored tier: free shows no crown marker", () => {
    const view = lineup({
      spots: [
        { teamIndex: 0, slot: "GK", userId: "u1", displayName: "Amir", tick: null, tier: "free" },
      ],
    });
    const { container } = render(<LineupPitch view={view} teamIndex={0} mode="view" />);
    expect(within(slotOf(container, "GK")).queryByLabelText("Elite member")).toBeNull();
  });

  it("guest (anonymous) view: names read Taken and no photo or tier is shown", () => {
    const view = lineup({
      spots: [
        {
          teamIndex: 0,
          slot: "GK",
          userId: "u1",
          displayName: "Amir",
          tick: null,
          avatarUrl: "https://cdn.example.test/amir.jpg",
          tier: "elite",
        },
      ],
    });
    const { container } = render(
      <LineupPitch view={view} teamIndex={0} mode="view" anonymous />,
    );
    const slot = slotOf(container, "GK");
    expect(within(slot).queryByRole("img")).toBeNull();
    expect(within(slot).queryByLabelText("Elite member")).toBeNull();
    expect(screen.getAllByText("Taken").length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain("Amir");
  });

  it("my own filled slot is a tappable badge that reports its team and slot", async () => {
    const onMineTap = vi.fn();
    const view = lineup({
      spots: [{ teamIndex: 0, slot: "GK", userId: "me", displayName: "Me", tick: null }],
      mySpot: { teamIndex: 0, slot: "GK" },
    });
    render(<LineupPitch view={view} teamIndex={0} mode="view" onMineTap={onMineTap} />);
    const mine = screen.getByRole("button", {
      name: "Your spot: Goalkeeper in Team Green. Tap for options.",
    });
    await userEvent.click(mine);
    expect(onMineTap).toHaveBeenCalledWith(0, "GK");
  });

  it("the pitch has obsidian turf stripes and every animation is motion-safe", () => {
    const view = lineup({
      spots: [
        {
          teamIndex: 0,
          slot: "GK",
          userId: "me",
          displayName: "Me",
          tick: null,
          avatarUrl: null,
          tier: "plus",
        },
      ],
      mySpot: { teamIndex: 0, slot: "GK" },
    });
    const { container } = render(
      <LineupPitch view={view} teamIndex={0} mode="view" onMineTap={vi.fn()} />,
    );
    const field = container.querySelector("[data-pitch-field]") as HTMLElement;
    expect(field).not.toBeNull();
    // Turf stripes are an SVG pattern inside the field (never bright green).
    expect(field.querySelector("pattern rect")).not.toBeNull();
    expect(field.querySelector("pattern rect")?.getAttribute("fill")).toContain("255,255,255");
    // Reduced-motion safe: every element that animates or transitions is gated by motion-safe:.
    // Check each class token: an ungated animate-* or transition* utility is an offender.
    const offenders = Array.from(container.querySelectorAll<HTMLElement>("[class]")).flatMap((el) =>
      (el.getAttribute("class") ?? "")
        .split(/\s+/)
        .filter((token) => /^(animate-|transition)/.test(token))
        .map((token) => `${el.tagName.toLowerCase()}:${token}`),
    );
    expect(offenders).toEqual([]);
    expect(container.querySelector(".motion-safe\\:transition-transform, [class*='motion-safe:']")).not.toBeNull();
  });
});
