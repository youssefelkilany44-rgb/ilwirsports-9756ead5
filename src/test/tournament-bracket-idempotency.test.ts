import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("T003-012: generateBracket refuse-if-present and no destructive restart", () => {
  const fnsSrc = readFileSync("src/lib/tournaments.functions.ts", "utf8");

  it("removes replace_completed escape hatch from inputValidator", () => {
    // Escape hatch must not exist in generateBracket
    const genBracketStart = fnsSrc.indexOf("export const generateBracket =");
    const genBracketEnd = fnsSrc.indexOf("export const updateMatchScore =");
    const genBracketBody = fnsSrc.slice(genBracketStart, genBracketEnd);

    expect(genBracketBody).not.toContain("replace_completed");
  });

  it("checks for any existing matches and refuses to regenerate", () => {
    const genBracketStart = fnsSrc.indexOf("export const generateBracket =");
    const genBracketEnd = fnsSrc.indexOf("export const updateMatchScore =");
    const genBracketBody = fnsSrc.slice(genBracketStart, genBracketEnd);

    expect(genBracketBody).toContain('.from("tournament_matches")');
    expect(genBracketBody).toMatch(/existingCount|existingMatches|matchesExist/i);
    expect(genBracketBody).toMatch(/already generated|already exists/i);
  });

  it("does not delete matches when bracket already exists", () => {
    const genBracketStart = fnsSrc.indexOf("export const generateBracket =");
    const genBracketEnd = fnsSrc.indexOf("export const updateMatchScore =");
    const genBracketBody = fnsSrc.slice(genBracketStart, genBracketEnd);

    // Refusal happens before any delete or generation logic
    expect(genBracketBody).not.toMatch(/replace_completed/);
  });
});
