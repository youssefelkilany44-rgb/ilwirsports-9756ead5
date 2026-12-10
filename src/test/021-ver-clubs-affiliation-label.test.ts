// @vitest-environment node
// 021 T061 / FR-047 (CLB-FR-06 no verified badge without an authoritative grant; CLB-FR-01 no false official claim).
// Pure characterization of the "Club Affiliation" step of createTeamWizardSteps (src/components/clubs/team-wizard-steps.tsx,
// step render at lines 237-256). The step's render() is called directly and its element tree is serialized, so no DOM is
// needed. Evidence class: LOCAL_TESTED (pure call of a shipped render function). The text is observed in source; the
// rendered page is not proven here.
// DEFECT DC3 (it.fails below): a club with no region is shown the words "Verified Community Club" in a step that says the
// team is officially affiliated with it. The club's verified flag is not read, and the label has no authority behind it.
import { describe, expect, it } from "vitest";
import { createTeamWizardSteps } from "@/components/clubs/team-wizard-steps";
import { translate } from "@/lib/i18n";

function affiliationTree(region: string | null) {
  const steps = createTeamWizardSteps({
    club: { id: "11111111-1111-4111-8111-111111111111", name: "Night Club", region },
    seasons: [],
    rosterCandidates: [],
    userTier: "free" as any,
    currentUserId: "00000000-0000-4000-8000-0000000000a1",
    currentUserName: "Captain",
    t: (key, values) => translate("en", key, values),
  });
  const step = steps.find((s) => s.title === "Club Affiliation");
  if (!step) throw new Error("Club Affiliation step not found");
  return JSON.stringify((step.render as any)({}));
}

describe("VER clubs T061 — the affiliation step's club label (CLB-FR-06, CLB-FR-01)", () => {
  it("a club with a region shows that region, and no verification word appears", () => {
    const tree = affiliationTree("Lagos");
    expect(tree).toContain("Night Club");
    expect(tree).toContain("Lagos");
    expect(tree).not.toMatch(/verified/i);
  });

  // Observed (pass). A club without a region gets the literal fallback.
  it("observed: a club with no region is labelled with the literal 'Verified Community Club'", () => {
    expect(affiliationTree(null)).toContain("Verified Community Club");
  });

  // DEFECT DC3, intended assertion: the step must not call the club verified unless the club's verified flag (granted only
  // through the audited workflow, 20260904030500) says so. The fallback is a neutral label or nothing.
  it.fails("DEFECT DC3 (CLB-FR-06): a club with no region must not be labelled as verified", () => {
    expect(affiliationTree(null)).not.toMatch(/verified/i);
  });
});
