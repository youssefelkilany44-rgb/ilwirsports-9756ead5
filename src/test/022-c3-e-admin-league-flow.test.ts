import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const route = readFileSync(
  resolve(process.cwd(), "src/routes/admin.leagues.$leagueId.tsx"),
  "utf8",
);

describe("C3-E-i admin league workflow", () => {
  it("exposes the seven steps as an accessible, keyboard-operable tab list", () => {
    const steps = ["create", "manageSeason", "players", "matches", "disputes", "payments", "close"];

    for (const step of steps) {
      expect(route).toContain(`id: "${step}"`);
      expect(route).toContain(`league.admin.flow.tab.${step}`);
    }

    expect(route).toContain('role="tablist"');
    expect(route).toContain('role="tab"');
    expect(route).toContain('role="tabpanel"');
    expect(route).toContain("aria-selected={activeTab === tab.id}");
    expect(route).toContain("aria-controls={`admin-league-panel-${tab.id}`}");
    expect(route).toContain("hidden={activeTab !== tab.id}");
    expect(route).toContain("handleFlowTabKeyDown");
  });

  it("places existing guarded league actions into the matching workflow steps", () => {
    for (const step of ["create", "manageSeason", "players", "matches", "disputes", "payments", "close"]) {
      expect(route).toContain(`activeTab === "${step}"`);
    }

    expect(route).toContain("<LeagueEditForm");
    expect(route).toContain("<CreateSeasonSheet");
    expect(route).toContain("<SeasonRow");
    expect(route).toContain("<SeasonPlayerIssues");
    expect(route).toContain("<SeasonStaffControls");
    expect(route).toContain("<SeasonDisputePanel");
    expect(route).toContain('to="/admin/competitions"');
    expect(route).toContain('to="/admin/payments"');
    expect(route).toContain("<SeasonClosePanel");
    expect(route).toContain("<LeagueLifecycleControls");
  });

  it("keeps player, match and close actions out of the season-edit panel", () => {
    const start = route.indexOf("function SeasonRow(");
    const end = route.indexOf("function NoSeasonSelected(", start);
    const seasonEditor = route.slice(start, end);

    expect(seasonEditor).not.toContain("<SeasonPlayerIssues");
    expect(seasonEditor).not.toContain("<SeasonStaffControls");
    expect(seasonEditor).not.toContain("<SeasonCloseReadiness");
    expect(seasonEditor).not.toContain("closeToPlayoffs");
  });
});
