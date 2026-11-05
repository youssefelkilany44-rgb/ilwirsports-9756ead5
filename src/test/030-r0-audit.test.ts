// @vitest-environment node
/**
 * 030 T060 — R0 verify-before-build contract.
 *
 * A ticked box is honest only when there is BOTH a real commit naming that task
 * ID as a whole word AND a focused test. `git log --grep <ID>` alone is NOT
 * proof: substring matches (e.g. "T030" inside an unrelated subject) produce
 * false positives, which is why this test uses a word boundary over the full
 * log rather than trusting --grep's substring match.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const log = execSync('git log --all --format="%H %s"', {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024, // the full multi-year log exceeds execSync's 1 MB default
  stdio: ["ignore", "pipe", "ignore"],
});

const hasWholeWordCommit = (id: string) =>
  log.split("\n").some((line) => new RegExp(`\\b${id}\\b`).test(line));

const specDirs = () =>
  readdirSync(`${ROOT}/specs`, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => `${ROOT}/specs/${d.name}/tasks.md`)
    .filter((p) => existsSync(p));

const uncheckedCount = (file: string) =>
  (readFileSync(file, "utf8").match(/^- \[ \]/gm) ?? []).length;

describe("030 T060 — R0 verify-before-build", () => {
  it("the generated ledger is current and counts real open rows", () => {
    // The generator also reads specs/*/SESSION_BACKLOG.md, so its total is >=
    // the tasks.md-only count. `--check` is the authoritative consistency gate.
    expect(() =>
      execSync("node scripts/build-task-ledger.mjs --check", {
        encoding: "utf8",
        maxBuffer: 8 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    ).not.toThrow();
    const actual = specDirs().reduce((sum, file) => sum + uncheckedCount(file), 0);
    const generated = readFileSync(
      `${ROOT}/docs/agentic/bus/TASK_LEDGER.generated.md`,
      "utf8",
    );
    const declared = Number(generated.match(/Total open: \*\*(\d+)\*\*/)?.[1] ?? -1);
    expect(declared).toBeGreaterThanOrEqual(actual);
    expect(actual).toBeGreaterThan(0);
  });

  it("rows closed in the 028/029 evidence ledgers carry a proof class and a real SHA", () => {
    const s028 = readFileSync(
      `${ROOT}/specs/028-unified-commerce-sessions-release/tasks.md`,
      "utf8",
    );
    for (const id of ["R028-45", "R028-49", "R028-61"]) {
      const row = s028.split("\n").find((l) => l.startsWith(`| ${id} |`));
      expect(row, `${id} missing from the evidence ledger`).toBeTruthy();
      expect(row).toMatch(/LOCAL_TESTED|LIVE_DB_PROVEN/);
    }
    // The A-B-A guard commit named in R028-61's evidence really exists.
    expect(log).toContain("2f6493083");

    const s029 = readFileSync(
      `${ROOT}/specs/029-auth-session-reliability/tasks.md`,
      "utf8",
    );
    for (const id of ["T063", "T064", "T065"]) {
      expect(s029).toMatch(new RegExp(`^- \\[x\\] ${id} `, "m"));
      const row = s029.split("\n").find((l) => l.startsWith(`| ${id} |`));
      expect(row, `${id} missing from the evidence ledger`).toBeTruthy();
      expect(row).toMatch(/LOCAL_TESTED|LIVE_DB_PROVEN|DEPLOYED/);
    }
    // Word-boundary commit check for the two Release A fixes and this spec.
    for (const id of ["T001", "T010"]) {
      expect(hasWholeWordCommit(id), `${id} has no whole-word commit`).toBe(true);
    }
  });

  it("Release A's two P0 fixes each name a focused test that exists", () => {
    const tasks = readFileSync(
      `${ROOT}/specs/030-session-compass-venue-release/tasks.md`,
      "utf8",
    );
    for (const [id, testFile] of [
      ["T001", "src/test/030-feed-never-undefined.test.ts"],
      ["T010", "src/test/030-position-removed.test.tsx"],
    ]) {
      const line = tasks.split("\n").find((l) => l.startsWith(`- [x] ${id} `));
      expect(line, `${id} must be ticked`).toBeTruthy();
      expect(line).toContain(testFile);
      expect(existsSync(`${ROOT}/${testFile}`)).toBe(true);
    }
  });

  it("no 030 task is ticked without its named focused test file", () => {
    const tasks = readFileSync(
      `${ROOT}/specs/030-session-compass-venue-release/tasks.md`,
      "utf8",
    );
    const ticked = tasks.split("\n").filter((l) => /^- \[x\] T\d+ /.test(l));
    for (const line of ticked) {
      const testFiles = [...line.matchAll(/`(src\/test\/[^`]+\.test\.(?:ts|tsx))`/g)].map(
        (m) => m[1],
      );
      // T000/T001/T010 are coordinator or Release A rows; T001/T010 are covered
      // above. Every other ticked row must name a real focused test file.
      if (/^- \[x\] T000 /.test(line)) continue;
      expect(testFiles.length, `no test named in: ${line.slice(0, 80)}`).toBeGreaterThan(0);
      for (const f of testFiles) {
        expect(existsSync(`${ROOT}/${f}`), `missing ${f}`).toBe(true);
      }
    }
  });

  it("Phase D / owner-gated rows stay open rather than being claimed as done", () => {
    const s029 = readFileSync(
      `${ROOT}/specs/029-auth-session-reliability/tasks.md`,
      "utf8",
    );
    expect(s029).toMatch(/^- \[ \] T014 /m);
    const s025 = readFileSync(`${ROOT}/specs/025-store-future-proof/tasks.md`, "utf8");
    for (const id of ["D01", "D02", "D03", "D04", "D05", "D06", "D07"]) {
      expect(s025).toMatch(new RegExp(`^- \\[ \\] ${id} `, "m"));
    }
  });
});
