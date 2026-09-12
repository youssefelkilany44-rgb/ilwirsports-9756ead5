import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

/**
 * T160 / FR-155: Contrast floor lint test.
 *
 * Scans all TS/TSX files in src/ and fails on any alpha-faded text classes that fall
 * below the WCAG AA 4.5:1 floor on the --obsidian (#141414) ground.
 *
 * Failing classes:
 * - text-mist/{25..70} (< 4.5:1)
 * - text-gold/{25..65} (< 4.5:1)
 * - text-pearl/{10..45} (< 4.5:1)
 *
 * Permitted classes (>= 4.5:1):
 * - text-mist/80, /85, /90
 * - text-gold/70, /80, /85, /90
 * - text-pearl/50, /60, /70, /80, /90
 */
describe("T160 / FR-155: WCAG AA contrast floor enforcement", () => {
  const FAILING_ALPHA_REGEX = /\btext-(mist\/(25|30|35|40|45|50|55|60|65|70)|gold\/(25|30|35|40|45|50|55|60|65)|pearl\/(10|15|20|25|30|35|40|45))\b/g;

  function collectSourceFiles(dir: string, fileList: string[] = []): string[] {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name !== "node_modules" &&
          entry.name !== ".git" &&
          entry.name !== "dist" &&
          entry.name !== ".output"
        ) {
          collectSourceFiles(fullPath, fileList);
        }
      } else if (/\.(tsx|ts)$/.test(entry.name) && !entry.name.endsWith(".test.ts") && !entry.name.endsWith(".test.tsx")) {
        fileList.push(fullPath);
      }
    }
    return fileList;
  }

  it("ensures zero sub-4.5:1 alpha text classes exist across src/", () => {
    const srcDir = path.resolve(__dirname, "..");
    const files = collectSourceFiles(srcDir);
    const violations: { file: string; line: number; match: string }[] = [];

    for (const file of files) {
      const fileContent = fs.readFileSync(file, "utf8");
      const lines = fileContent.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const matches = line.match(FAILING_ALPHA_REGEX);
        if (matches) {
          for (const m of matches) {
            violations.push({
              file: path.relative(path.resolve(__dirname, "../.."), file),
              line: i + 1,
              match: m,
            });
          }
        }
      }
    }

    expect(
      violations,
      `Found ${violations.length} sub-4.5:1 contrast violations:\n` +
        violations.map((v) => `  ${v.file}:${v.line} -> ${v.match}`).join("\n"),
    ).toHaveLength(0);
  }, 60000);
});

function srgbToLinear(c: number): number {
  const norm = c / 255;
  return norm <= 0.04045 ? norm / 12.92 : Math.pow((norm + 0.055) / 1.055, 2.4);
}

function luminance(r: number, g: number, b: number): number {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("T033 / T158 / T163 / T166: Measured WCAG contrast ratios", () => {
  const obsidianL = luminance(20, 20, 20); // #141414
  const pearlL = luminance(245, 245, 242); // #F5F5F2
  const goldL = luminance(212, 168, 87); // #D4A857
  const mistL = luminance(163, 163, 163); // #A3A3A3
  const emeraldL = luminance(54, 211, 153); // #36D399

  it("verifies full opacity tokens on obsidian meet WCAG AA (>= 4.5:1) and AAA (>= 7.0:1)", () => {
    const pearlRatio = contrastRatio(pearlL, obsidianL);
    const goldRatio = contrastRatio(goldL, obsidianL);
    const mistRatio = contrastRatio(mistL, obsidianL);
    const emeraldRatio = contrastRatio(emeraldL, obsidianL);

    expect(pearlRatio).toBeGreaterThanOrEqual(16.0);
    expect(goldRatio).toBeGreaterThanOrEqual(8.0);
    expect(mistRatio).toBeGreaterThanOrEqual(7.0);
    expect(emeraldRatio).toBeGreaterThanOrEqual(9.0);
  });

  it("proves prior failing alpha classes fell below 4.5:1 floor", () => {
    // text-mist/60 over obsidian (0.6*163 + 0.4*20 = 106)
    const mist60L = luminance(106, 106, 106);
    const mist60Ratio = contrastRatio(mist60L, obsidianL);
    expect(mist60Ratio).toBeLessThan(4.5);

    // text-mist/40 over obsidian (0.4*163 + 0.6*20 = 77)
    const mist40L = luminance(77, 77, 77);
    const mist40Ratio = contrastRatio(mist40L, obsidianL);
    expect(mist40Ratio).toBeLessThan(3.0);
  });
});

describe("T005 / FR-014: Golden Week legibility & gradient stop contrast", () => {
  const teaserPath = path.resolve(__dirname, "../components/sessions/GoldenWeekTeaser.tsx");
  const teaserSrc = fs.readFileSync(teaserPath, "utf8");

  // Gradient stop 0 (0%): oklch(0.16 0.02 260) -> sRGB ~rgb(17, 21, 28)
  const stop0L = luminance(17, 21, 28);
  // Gradient stop 1 (55%): oklch(0.20 0.04 250) -> sRGB ~rgb(22, 28, 42)
  const stop1L = luminance(22, 28, 42);

  // Proposed text-pearl/90 -> ~rgb(221, 221, 218)
  const pearl90L = luminance(221, 221, 218);

  it("verifies text-pearl/90 achieves WCAG AAA (>= 7.0:1) contrast against actual gradient stops", () => {
    const ratioStop0 = contrastRatio(pearl90L, stop0L);
    const ratioStop1 = contrastRatio(pearl90L, stop1L);

    expect(ratioStop0).toBeGreaterThanOrEqual(10.0);
    expect(ratioStop1).toBeGreaterThanOrEqual(9.0);
  });

  it("enforces GoldenWeekTeaser subtitle font size meets app minimum (>= 12px) and avoids sub-12px mist", () => {
    // NEGATIVE CONTROL: Must NOT contain text-[10.5px] or sub-12px mist text
    expect(teaserSrc).not.toContain("text-[10.5px]");
    expect(teaserSrc).not.toContain("text-[10.5px] text-mist");

    // TARGET: Must use >= 12px with high-contrast pearl text
    expect(teaserSrc).toMatch(/text-(?:\[12px\]|xs)\s+(?:font-medium\s+)?text-pearl(?:\/90)?/);
  });
});

