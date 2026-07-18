import { describe, expect, it } from "vitest";
import { buildIlwirStoreMediaPlan, ILWIR_PILLARS } from "@/lib/ilwir-store-brand";

describe("ILWIR store media plan", () => {
  it("uses the canonical five pillars and knee-covering modesty lock", () => {
    const plan = buildIlwirStoreMediaPlan(
      { title: "Training top", description: "Black technical top" },
      { rights: "owned", mode: "concept_rebrand" },
    );
    expect(plan.pillars).toEqual(["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"]);
    expect(plan.shots.map((shot) => shot.prompt).join(" ")).toContain("cover both knees");
    expect(ILWIR_PILLARS).toHaveLength(5);
  });

  it("downgrades an unlicensed redesign to non-destructive catalog framing", () => {
    const plan = buildIlwirStoreMediaPlan(
      { title: "Supplier bottle", sourceBrand: "Supplier Brand" },
      { rights: "unknown", mode: "concept_rebrand" },
    );
    expect(plan.effective_mode).toBe("catalog_frame");
    expect(plan.can_transform_product).toBe(false);
    expect(plan.warnings.join(" ")).toContain("Rights are unconfirmed");
  });
});
