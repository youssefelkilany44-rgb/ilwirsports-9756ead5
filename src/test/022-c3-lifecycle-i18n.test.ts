import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";

const root = process.cwd();
const files = [
  "src/routes/admin.leagues.tsx",
  "src/routes/admin.leagues.index.tsx",
  "src/routes/admin.leagues.$leagueId.tsx",
];
const routeText = files.map((file) => readFileSync(join(root, file), "utf8")).join("\n");
const keys = new Set<string>([...routeText.matchAll(/t\("(league\.admin(?:\.lifecycle)?\.[A-Za-z0-9_.]+)"\)/g)].map((match) => match[1]));
keys.add("league.admin.restricted.title");
keys.add("league.admin.restricted.body");
keys.add("league.admin.accessError.title");
keys.add("league.admin.accessError.body");
for (const key of [
  "league.admin.lifecycle.count.paid_entry_count", "league.admin.lifecycle.count.pending_entry_count",
  "league.admin.lifecycle.count.active_team_entry_count", "league.admin.lifecycle.count.active_flex_entry_count",
  "league.admin.lifecycle.count.played_fixture_count", "league.admin.lifecycle.count.scheduled_fixture_count",
  "league.admin.lifecycle.count.played_flex_match_count", "league.admin.lifecycle.count.open_flex_match_count",
  "league.admin.lifecycle.count.honour_record_count", "league.admin.lifecycle.count.history_record_count",
]) keys.add(key);

describe("league admin lifecycle copy", () => {
  it("has a nonempty dictionary value for every lifecycle UI key in all supported locales", () => {
    for (const locale of ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const) {
      for (const key of keys) {
        expect(DOMAIN_DICTIONARIES[locale][key as keyof typeof DOMAIN_DICTIONARIES.en], `${locale}:${key}`).toBeTruthy();
      }
    }
  });
});
