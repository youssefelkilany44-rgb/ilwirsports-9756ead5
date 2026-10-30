import { describe, expect, it } from "vitest";
import { ADMIN_OPERATIONS_REGISTRY } from "@/lib/admin-operations-registry";

// T021 / FR-006 — every entry marked full_guide must carry the seven clauses of
// contracts/admin-registry-entry.md C2, and no clause may be generic filler that
// reads identically on another surface.
const DEFAULT_PURPOSE = "Unverified purpose — awaiting audit.";
const DEFAULT_NEXT = "Audit this surface and populate the registry entry.";
const DEFAULT_UNVERIFIED = "Unverified.";

const fullGuides = ADMIN_OPERATIONS_REGISTRY.filter((e) => e.guideStatus === "full_guide");

function clausesOf(e: (typeof ADMIN_OPERATIONS_REGISTRY)[number]) {
  return {
    source: e.exactInputSources,
    freshness: e.freshnessModel,
    actionChain: e.actions,
    auditTrail: e.auditDestination,
    emptyMeaning: e.emptyMeaning,
    warningMeaning: e.warningMeaning,
    nextAction: e.firstFounderAction,
  };
}

describe("T021 / FR-006: full guides carry all seven clauses", () => {
  it("there is at least one full guide to check", () => {
    expect(fullGuides.length).toBeGreaterThanOrEqual(30);
  });

  it.each(fullGuides.map((e) => [e.id, e] as const))("%s carries the seven clauses", (_id, e) => {
    const c = clausesOf(e);

    // A read-only surface has no action chain by definition: it must say so
    // with actionTrace === "read_only" instead of leaving the clause empty.
    const readOnly = e.actionTrace === "read_only";

    expect(c.source.length, "source").toBeGreaterThan(0);
    expect(c.freshness, "freshness").not.toBe("unknown");
    expect(
      readOnly || c.actionChain.length > 0,
      "action chain (non-empty, or explicitly read_only)",
    ).toBe(true);
    expect(c.auditTrail !== undefined, "audit trail field present (null is explicit)").toBe(true);
    expect(c.emptyMeaning, "empty meaning").not.toBe(DEFAULT_UNVERIFIED);
    expect(c.warningMeaning, "warning meaning").not.toBe(DEFAULT_UNVERIFIED);
    expect(c.nextAction, "next action").not.toBe(DEFAULT_NEXT);
    expect(e.founderPurpose, "purpose").not.toBe(DEFAULT_PURPOSE);
  });

  it("no full guide reuses another surface's empty-meaning or next-action sentence verbatim", () => {
    const emptySeen = new Map<string, string>();
    const nextSeen = new Map<string, string>();
    const dupes: string[] = [];

    for (const e of fullGuides) {
      const prevEmpty = emptySeen.get(e.emptyMeaning);
      if (prevEmpty) dupes.push(`emptyMeaning: ${prevEmpty} = ${e.id}`);
      else emptySeen.set(e.emptyMeaning, e.id);

      const prevNext = nextSeen.get(e.firstFounderAction);
      if (prevNext) dupes.push(`firstFounderAction: ${prevNext} = ${e.id}`);
      else nextSeen.set(e.firstFounderAction, e.id);
    }

    expect(dupes).toEqual([]);
  });

  it("negative control: a default-filled entry fails the clause check", () => {
    const filler = {
      exactInputSources: [] as string[],
      freshnessModel: "unknown",
      actions: [] as string[],
      auditDestination: null,
      emptyMeaning: DEFAULT_UNVERIFIED,
      warningMeaning: DEFAULT_UNVERIFIED,
      firstFounderAction: DEFAULT_NEXT,
    };
    const failing = [
      filler.exactInputSources.length > 0,
      filler.freshnessModel !== "unknown",
      filler.actions.length > 0,
      filler.emptyMeaning !== DEFAULT_UNVERIFIED,
      filler.warningMeaning !== DEFAULT_UNVERIFIED,
      filler.firstFounderAction !== DEFAULT_NEXT,
    ];
    expect(failing.every(Boolean)).toBe(false);
  });
});
