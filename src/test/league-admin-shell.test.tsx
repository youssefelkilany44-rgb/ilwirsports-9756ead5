/**
 * Spec 024 T040 (US6) — League Admin panel shell: seven stages in order, access and state messages (FR-027, SC-009).
 */
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { LeagueAdminShell, type ShellStage } from "@/components/leagues/admin/LeagueAdminShell";

import { LocaleStoreProvider } from "@/lib/i18n";
import type { ReactElement, ReactNode } from "react";

function EnWrapper({ children }: { children: ReactNode }) {
  return <LocaleStoreProvider initial="en">{children}</LocaleStoreProvider>;
}
/** Renders with the English locale store, as the app does. */
function renderEn(ui: ReactElement) {
  return render(ui, { wrapper: EnWrapper });
}

afterEach(cleanup);

const STAGES: ShellStage[] = [
  { key: "setup", count: 1, access: "read_only", reason: "wiring_pending" },
  { key: "teams", count: 4, access: "read_only", reason: "no_grant_for_stage" },
  { key: "fixtures", count: 12, access: "read_only", reason: "no_grant_for_stage" },
  { key: "results", count: 3, access: "read_only", reason: "no_grant_for_stage" },
  { key: "disputes", count: 0, access: "read_only", reason: "no_grant_for_stage" },
  { key: "media", count: null, access: "read_only", reason: "no_grant_for_stage" },
  { key: "close", count: null, access: "read_only", reason: "no_grant_for_stage" },
];

describe("T040 League Admin shell", () => {
  it("shows the seven stages in order, each as a heading", () => {
    renderEn(<LeagueAdminShell leagueName="Test League" hasAccess stages={STAGES} loading={false} error={null} />);
    const headings = screen
      .getAllByRole("heading", { level: 2 })
      .map((h) => h.textContent?.trim());
    expect(headings).toEqual(["Setup", "Teams", "Fixtures", "Results / Sheets", "Disputes", "Media", "Close"]);
  });

  it("shows a count and a status for each stage", () => {
    renderEn(<LeagueAdminShell leagueName="Test League" hasAccess stages={STAGES} loading={false} error={null} />);
    const teams = screen.getByRole("region", { name: "Teams" });
    expect(within(teams).getByText("4")).toBeTruthy();
    expect(within(teams).getByText(/Your grant does not include this stage/)).toBeTruthy();
  });

  it("says you do not have league staff access when there is no grant", () => {
    renderEn(<LeagueAdminShell leagueName="Test League" hasAccess={false} stages={[]} loading={false} error={null} />);
    expect(screen.getByText("You do not have league staff access")).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("shows a loading state", () => {
    renderEn(<LeagueAdminShell leagueName={null} hasAccess={false} stages={[]} loading error={null} />);
    expect(screen.getByRole("status").textContent).toMatch(/Loading/);
  });

  it("shows an error state that is announced", () => {
    renderEn(<LeagueAdminShell leagueName={null} hasAccess={false} stages={[]} loading={false} error="Network failed" />);
    expect(screen.getByRole("alert").textContent).toMatch(/Network failed/);
  });
});
