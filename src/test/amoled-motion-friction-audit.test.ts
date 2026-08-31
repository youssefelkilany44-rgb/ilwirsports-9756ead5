import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { tap, transitions } from "@/lib/motion";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const clubCard = read("src/components/clubs/ClubCard.tsx");
const scoreSheet = read("src/components/leagues/ScoreSheet.tsx");
const crest = read("src/components/clubs/ClubCrest.tsx");

describe("AMOLED luxury interaction audit", () => {
  it("uses the shared tactile spring with a 0.97 press scale", () => {
    expect(tap).toEqual({ scale: 0.97 });
    expect(transitions.spring).toMatchObject({ type: "spring", stiffness: 380, damping: 28 });
    expect(clubCard).toContain("whileTap={tap}");
    expect(clubCard).toContain("transition={transitions.spring}");
  });

  it("renders score changes in a stable mono, tabular-numeric ticker", () => {
    expect(scoreSheet).toContain("font-mono text-lg tabular-nums");
    expect(scoreSheet).toContain("font-mono text-[13px] tabular-nums");
  });

  it("keeps crest light as a static gold highlight, not a floaty idle animation", () => {
    expect(crest).toContain('stopColor="#FFFFFF" stopOpacity="0.26"');
    expect(crest).not.toMatch(/animate-|motion\.|keyframes/i);
  });
});
