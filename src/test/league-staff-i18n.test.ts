/**
 * Spec 024 US6 i18n guard: every league.staff.* key exists, non-empty, in all seven locales (ms, ar, id, tr, ur, fr, en),
 * and every literal league.staff.* key used by the US6 files is defined.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";
import { LOCALES } from "@/lib/i18n";

const US6_FILES = [
  "src/components/leagues/admin/LeagueAdminShell.tsx",
  "src/components/leagues/admin/CloseStagePanel.tsx",
  "src/components/leagues/admin/TiebreakVersionControl.tsx",
  "src/components/leagues/admin/LeagueStaffGrantsPanel.tsx",
  "src/components/leagues/admin/LeagueStaffAccessSection.tsx",
  "src/routes/leagues.$leagueId.admin.tsx",
];

// Keys built at run time from a finite set. Each member must exist too.
const DYNAMIC = [
  ...["setup", "teams", "fixtures", "results", "disputes", "media", "close"].map((s) => `league.staff.stage.${s}`),
  ...[
    "no_matches",
    "unplayed_fixtures",
    "unplayed_flex_matches",
    "unconfirmed_sheets",
    "open_disputes",
    "open_flex_disputes",
    "unpaid_teams",
    "not_ready_unknown",
  ].map((b) => `league.staff.blocker.${b}`),
  "league.staff.tiebreak.v1",
  "league.staff.tiebreak.v2",
];

describe("US6 league staff copy", () => {
  it("every league.staff key is present and non-empty in all seven locales", () => {
    const enKeys = Object.keys(DOMAIN_DICTIONARIES.en).filter((k) => k.startsWith("league.staff."));
    expect(enKeys.length).toBeGreaterThan(40);
    for (const locale of LOCALES) {
      const dict = DOMAIN_DICTIONARIES[locale] as Record<string, string>;
      for (const key of enKeys) {
        expect(typeof dict[key], `${locale}: ${key}`).toBe("string");
        expect(dict[key].trim().length, `${locale}: ${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("every literal and dynamic key used by the US6 files is defined in English", () => {
    const en = DOMAIN_DICTIONARIES.en as Record<string, string>;
    const used = new Set<string>(DYNAMIC);
    for (const file of US6_FILES) {
      const src = readFileSync(join(process.cwd(), file), "utf8");
      for (const m of src.matchAll(/"(league\.staff\.[a-zA-Z0-9_.]+)"/g)) used.add(m[1]);
    }
    const missing = [...used].filter((k) => typeof en[k] !== "string");
    expect(missing).toEqual([]);
  });

  it("the admin copy never names the admin role as a grantable league stage", () => {
    const en = DOMAIN_DICTIONARIES.en as Record<string, string>;
    expect(en["league.staff.stage.admin"]).toBeUndefined();
  });
});
