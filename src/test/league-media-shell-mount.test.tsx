/**
 * Spec 024 T036 (US5, FR-031): the League Admin shell mounts the Media panel in the Media stage only, and only
 * when the stage is editable for this holder. Every other stage stays a plain section.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { LeagueAdminShell, type ShellStage } from "@/components/leagues/admin/LeagueAdminShell";
import { LocaleStoreProvider } from "@/lib/i18n";
import type { ReactNode } from "react";

vi.mock("@/components/leagues/admin/MediaLinks", () => ({
  MediaLinks: ({ fixtures }: { fixtures: unknown[] }) => <p>Media panel for {fixtures.length} fixtures</p>,
}));

function EnWrapper({ children }: { children: ReactNode }) {
  return <LocaleStoreProvider initial="en">{children}</LocaleStoreProvider>;
}

afterEach(cleanup);

const FIXTURES = [
  { id: "f1", label: "Round 1" },
  { id: "f2", label: "Round 2" },
];

function stages(overrides: Partial<Record<string, Partial<ShellStage>>>): ShellStage[] {
  const base: ShellStage[] = [
    { key: "setup", count: 1, access: "read_only", reason: "no_grant_for_stage" },
    { key: "teams", count: 4, access: "read_only", reason: "no_grant_for_stage" },
    { key: "fixtures", count: 12, access: "read_only", reason: "no_grant_for_stage" },
    { key: "results", count: 3, access: "read_only", reason: "no_grant_for_stage" },
    { key: "disputes", count: 0, access: "read_only", reason: "no_grant_for_stage" },
    { key: "media", count: 2, access: "read_only", reason: "no_grant_for_stage" },
    { key: "close", count: null, access: "read_only", reason: "no_grant_for_stage" },
  ];
  return base.map((s) => ({ ...s, ...(overrides[s.key] ?? {}) }) as ShellStage);
}

function renderShell(list: ShellStage[], mediaFixtures?: typeof FIXTURES) {
  return render(
    <LeagueAdminShell
      leagueName="Lions League"
      hasAccess
      stages={list}
      loading={false}
      error={null}
      mediaFixtures={mediaFixtures}
    />,
    { wrapper: EnWrapper },
  );
}

function stageSection(stage: string): HTMLElement {
  const el = document.querySelector(`[data-stage="${stage}"]`);
  expect(el, `stage ${stage} must render`).not.toBeNull();
  return el as HTMLElement;
}

describe("LeagueAdminShell: Media panel mount (T036)", () => {
  it("mounts the Media panel inside the media stage when that stage is editable", () => {
    renderShell(
      stages({ media: { access: "editable", reason: null } }),
      FIXTURES,
    );
    expect(within(stageSection("media")).getByText("Media panel for 2 fixtures")).toBeInTheDocument();
  });

  it("does not mount the Media panel when the media stage is read only", () => {
    renderShell(stages({}), FIXTURES);
    expect(screen.queryByText(/Media panel for/)).toBeNull();
  });

  it("mounts nothing in other stages, even when they are editable", () => {
    renderShell(
      stages({
        media: { access: "editable", reason: null },
        setup: { access: "editable", reason: null },
      }),
      FIXTURES,
    );
    expect(within(stageSection("setup")).queryByText(/Media panel for/)).toBeNull();
    expect(screen.getAllByText(/Media panel for/)).toHaveLength(1);
  });

  it("mounts nothing when no fixtures are passed, so the stage stays a placeholder", () => {
    renderShell(stages({ media: { access: "editable", reason: null } }));
    expect(screen.queryByText(/Media panel for/)).toBeNull();
  });
});
