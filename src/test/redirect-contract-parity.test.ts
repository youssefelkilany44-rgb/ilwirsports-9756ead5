import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { readRedirectContract } from "@/test/_helpers/redirect-contract";
import { resolveNextStep } from "@/lib/next-step";

/**
 * Doc ↔ code parity for the redirect contract.
 *
 * Source of truth: docs/redirect-allowlist.md
 *
 * If a future PR documents a new auth surface, renames a test file, or
 * removes a row from the "Failing-test → spec map" table, these tests
 * fail with a pointer back to the spec so the drift is impossible to
 * miss in code review.
 */
describe("resolver matches documented allowlist contract", () => {
  const contract = readRedirectContract();

  it("parses at least the four known auth surfaces from the spec", () => {
    expect(
      contract.authSurfaces.length,
      `expected auth surfaces in ${contract.docPath} — section "Stage 2: resolveNextStep loop guards"`,
    ).toBeGreaterThanOrEqual(4);
    expect(contract.authSurfaces).toContain("/login");
    expect(contract.authSurfaces).toContain("/admin/login");
  });

  it("documents the post-onboarding loop guard", () => {
    expect(
      contract.guardsPostOnboarding,
      `post-onboarding loop guard missing from ${contract.docPath}`,
    ).toBe(true);
  });

  for (const surface of readRedirectContract().authSurfaces) {
    it(`strips documented auth surface: ${surface}`, () => {
      expect(
        resolveNextStep({ redirect: surface, onboardingComplete: true }),
        `resolver returned ${surface} — see docs/redirect-allowlist.md "Stage 2 loop guards"`,
      ).not.toBe(surface);
    });
  }
});

describe("failing-test → spec map is intact", () => {
  const contract = readRedirectContract();

  it("documents every required test file", () => {
    expect(
      contract.failingTestMap.length,
      "Failing-test → spec map table is empty",
    ).toBeGreaterThan(0);
    // These tests are load-bearing — the spec must keep pointing at them.
    const required = [
      "src/test/redirect-allowlist.test.ts",
      "src/test/redirect-no-loops.test.ts",
      "src/test/redirect-matrix.test.ts",
    ];
    for (const r of required) {
      expect(
        contract.failingTestMap,
        `${r} is missing from the "Failing-test → spec map" table in docs/redirect-allowlist.md`,
      ).toContain(r);
    }
  });

  for (const file of readRedirectContract().failingTestMap) {
    it(`linked test file exists on disk: ${file}`, () => {
      const abs = resolve(process.cwd(), file);
      expect(
        existsSync(abs),
        `docs/redirect-allowlist.md links to ${file} but it was renamed/deleted — update the spec or restore the file`,
      ).toBe(true);
    });
  }

  it("this test file links back to the spec", () => {
    // Guarantees future contributors editing the parity test cannot drop
    // the doc reference that ties failures back to the contract.
    const self = readFileSync(
      resolve(process.cwd(), "src/test/redirect-contract-parity.test.ts"),
      "utf8",
    );
    expect(
      self,
      "redirect-contract-parity.test.ts must reference docs/redirect-allowlist.md",
    ).toMatch(/docs\/redirect-allowlist\.md/);
  });
});
