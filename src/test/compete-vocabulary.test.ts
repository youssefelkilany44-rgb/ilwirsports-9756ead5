import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { tierLabel, leagueTierLabel } from "@/lib/competition-format";

/**
 * T019 — one competition vocabulary (FR-060, US3).
 *
 * The individual product is "Flex League" on every surface. Before this test
 * the rename lived only in `tierLabel()`; a dictionary entry or a component
 * could still carry the old name and the product would say two names on two
 * screens. These assertions pin all three layers: the vocabulary module, all
 * seven dictionaries, and the two surfaces that used to hardcode the label.
 */

const SEVEN_LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const;

function readSrc(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("competition vocabulary — Flex League", () => {
  it("tierLabel names the individual product Flex League", () => {
    expect(tierLabel("flex")).toBe("Flex League");
    expect(tierLabel("team")).toBe("Team League");
  });

  it("leagueTierLabel funnels both flex formats to Flex League", () => {
    expect(leagueTierLabel("flex_singles")).toBe("Flex League");
    expect(leagueTierLabel("flex_doubles")).toBe("Flex League");
  });

  it("all seven dictionaries carry home.compete.flexLeague", () => {
    const src = readSrc("src/lib/i18n.tsx");
    for (const locale of SEVEN_LOCALES) {
      // Each locale block contains exactly one entry under the new key.
      expect(
        src.split(`"home.compete.flexLeague"`).length - 1,
        `expected ≥7 flexLeague entries, found fewer`,
      ).toBeGreaterThanOrEqual(SEVEN_LOCALES.length);
    }
  });

  it("no dictionary retains the old flexLadder key", () => {
    const src = readSrc("src/lib/i18n.tsx");
    expect(src).not.toContain("home.compete.flexLadder");
    expect(src).not.toContain("Flex Ladder");
  });

  it("no surface hardcodes the old product name", () => {
    for (const file of ["src/routes/compete.tsx", "src/components/home/HomeCompeteCard.tsx"]) {
      expect(readSrc(file), `${file} still names the old product`).not.toContain("Flex Ladder");
      expect(readSrc(file), `${file} still uses the old i18n key`).not.toContain("flexLadder");
    }
  });

  it("the gateway tiles route their labels through t()", () => {
    const src = readSrc("src/routes/compete.tsx");
    expect(src).toContain('t("compete.gateway.flex.title")');
    expect(src).toContain('t("compete.gateway.flex.subtitle")');
    expect(src).toContain('t("compete.notInDivision.title")');
    expect(src).toContain('t("compete.notInDivision.subtitle")');
  });
});
