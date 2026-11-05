// @vitest-environment node
/**
 * 030 T061 / T070 — lane self-audit and converge gate contract.
 *
 * This is the named focused test behind the two coordinator rows. It proves the
 * things a coordinator actually has to check: no unfinished markers in the new
 * files, no duplicate systems left by consolidation, every lane closed, an
 * evidence ledger with a real guard record, and a clean diff.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd().replace(/\\/g, "/");
const SPEC = `${ROOT}/specs/030-session-compass-venue-release`;
const read = (p: string) => readFileSync(`${ROOT}/${p}`, "utf8");

const NEW_SOURCE = [
  "src/components/sessions/DeferredMapMount.tsx",
  "src/components/sessions/LuxuryQiblaCompass.tsx",
  "src/components/sessions/PremiumSessionMap.tsx",
  "src/components/sessions/SessionVenueField.tsx",
  "src/components/sessions/VenuePrayerSurface.tsx",
  "src/components/sessions/compass.css",
  "src/routes/sessions.$sessionId.tsx",
  "src/routes/sessions.map.tsx",
];

describe("030 T061 — lane self-audit", () => {
  it("leaves no TODO / FIXME / XXX in any new or changed source file", () => {
    for (const file of NEW_SOURCE) {
      const src = read(file);
      // A pre-existing marker is not acceptable either: these files are owned
      // by this spec now, so the whole file must be clean.
      expect(src, `unfinished marker in ${file}`).not.toMatch(/\b(TODO|FIXME|XXX)\b/);
    }
  });

  it("closed every lane and recorded the converge review", () => {
    const lanes = [
      "feed",
      "position",
      "compass",
      "venue-map",
      "create-map",
      "perf",
      "docs",
    ];
    for (const lane of lanes) {
      const body = readFileSync(`${SPEC}/bus/lanes/${lane}.md`, "utf8");
      expect(body, `${lane} lane is still open`).toMatch(/^status: done$/m);
    }
    const evidence = readFileSync(`${SPEC}/EVIDENCE.md`, "utf8");
    expect(evidence).toContain("## Converge review — T070");
    expect(evidence).toContain("PRE-PUSH GUARD: OK");
  });

  it("keeps one owner per system after consolidation", () => {
    const detail = read("src/routes/sessions.$sessionId.tsx");
    expect(detail.match(/<VenuePrayerSurface/g) ?? []).toHaveLength(1);
    expect(detail).not.toContain("PositionPicker");
    expect(detail).not.toContain("<WeatherCompanion");
    expect(detail).not.toContain("<PlayerPrayerCard");
    const field = read("src/components/sessions/SessionVenueField.tsx");
    expect(field.match(/<VenueLiveMapCard/g) ?? []).toHaveLength(1);
    expect(field).toContain("onPinMove={(la, ln) =>");
  });

  it("records 0 CRITICAL / 0 HIGH in analyze", () => {
    const analyze = readFileSync(`${SPEC}/analyze.md`, "utf8");
    expect(analyze).toMatch(/0 CRITICAL, 0 HIGH/);
  });
});

describe("030 T070 — converge gate contract", () => {
  it("has a clean diff and a current generated task ledger", () => {
    expect(() =>
      execFileSync("git", ["diff", "--check"], { cwd: ROOT, stdio: "pipe" }),
    ).not.toThrow();
    expect(() =>
      execFileSync("node", ["scripts/build-task-ledger.mjs", "--check"], {
        cwd: ROOT,
        stdio: "pipe",
      }),
    ).not.toThrow();
  });

  it("names a real focused test file for every ticked 030 task", () => {
    const tasks = readFileSync(`${SPEC}/tasks.md`, "utf8");
    const ticked = tasks.split("\n").filter((l) => /^- \[x\] T\d+ /.test(l));
    for (const line of ticked) {
      // T000 is a read-only coordinator reconciliation (git state, worktrees,
      // bus, error report); it has no focused test by definition. The R0 audit
      // test applies the same exemption.
      if (/^- \[x\] T000 /.test(line)) continue;
      const named = [...line.matchAll(/`(src\/test\/[^`]+\.test\.(?:ts|tsx))`/g)].map(
        (m) => m[1],
      );
      expect(named.length, `no test named in: ${line.slice(0, 70)}`).toBeGreaterThan(0);
      for (const file of named) {
        expect(existsSync(`${ROOT}/${file}`), `missing ${file}`).toBe(true);
      }
    }
  });
});
