import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * C1 — campaign edit must preserve untouched persisted fields.
 *
 * Data boundary: updateCampaign overwrites the whole row from the edit
 * payload, so the editor must LOAD every persisted field (body,
 * deep_link_target, url). Omitting any of them at load time silently wipes
 * notification copy on the next save of an unrelated field.
 *
 * Regression pins:
 * - populated body survives edit of an unrelated field (no hardcoded "");
 * - populated deep link target survives (bound from row, never defaulted);
 * - missing/null optional fields legitimately fall back ("", default target);
 * - the listMonitoring projection carries body + deep_link_target.
 */
const FN_SRC = readFileSync(join(process.cwd(), "src/lib/campaigns.functions.ts"), "utf8");
const UI_SRC = readFileSync(
  join(process.cwd(), "src/routes/admin.notifications.campaigns.tsx"),
  "utf8",
);

describe("C1 · campaign edit preserves persisted fields", () => {
  it("listMonitoring projection carries body and deep_link_target", () => {
    const fnBlock = FN_SRC.match(
      /export const listMonitoring[\s\S]*?\.from\("push_campaigns"\)[\s\S]*?\.select\([\s\S]*?"([^"]+)"\s*,?\s*\)/,
    );
    expect(fnBlock).not.toBeNull();
    const cols = (fnBlock?.[1] ?? "").split(",");
    expect(cols).toContain("body");
    expect(cols).toContain("deep_link_target");
  });

  it("Edit call site binds the persisted body, never a hardcoded empty string", () => {
    const editCall = UI_SRC.match(/loadForEdit\(\{[\s\S]*?\}\)\s*\}/);
    expect(editCall).not.toBeNull();
    const call = editCall?.[0] ?? "";
    // Negative control: a hardcoded body wipes the message on save.
    expect(call).not.toMatch(/body:\s*""/);
    // Positive: body comes from the loaded row (null-safe).
    expect(call).toMatch(/body:\s*row\.body\s*\?\?\s*""/);
  });

  it("Edit call site binds the persisted deep link target with a default fallback", () => {
    const editCall = UI_SRC.match(/loadForEdit\(\{[\s\S]*?\}\)\s*\}/);
    const call = editCall?.[0] ?? "";
    expect(call).toMatch(/deep_link_target:\s*row\.deep_link_target\s*\?\?/);
  });

  it("draft row type carries the optional persisted fields (null-safe)", () => {
    expect(UI_SRC).toMatch(/body\?:\s*string\s*\|\s*null/);
  });
});
