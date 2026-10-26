/**
 * Spec 024 T047 (US7, FR-028): the "Clubs may create leagues" flag is registered in the existing feature-flag
 * registry, defaults OFF with no row, is a policy switch rather than a module (so "enable all modules" can never
 * turn it on), and is shown on the ILWIR admin features page, which sits under the /admin guard.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  FEATURE_KEYS,
  MODULE_FEATURE_KEYS,
  POLICY_FEATURE_KEYS,
  flagDefaultEnabled,
} from "@/lib/feature-flags";

const KEY = "clubs_may_create_leagues";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const flags = read("src/lib/feature-flags.tsx");
const features = read("src/routes/admin.features.tsx");

/** The source text of one `DEFAULTS.<key> = { ... }` block. */
function defaultsBlock(key: string): string {
  const start = flags.indexOf(`DEFAULTS.${key} = {`);
  expect(start, `no DEFAULTS.${key} block`).toBeGreaterThan(-1);
  return flags.slice(start, flags.indexOf("};", start) + 2);
}

describe("clubs_may_create_leagues is registered (T047, FR-028)", () => {
  it("is a feature key in the existing registry", () => {
    expect(FEATURE_KEYS).toContain(KEY);
  });

  it("is a policy switch, not a module, so bulk enable never turns it on", () => {
    expect(POLICY_FEATURE_KEYS).toEqual([KEY]);
    expect(MODULE_FEATURE_KEYS).not.toContain(KEY);
    expect(MODULE_FEATURE_KEYS).toContain("clubs");
    expect(MODULE_FEATURE_KEYS.length + POLICY_FEATURE_KEYS.length).toBe(FEATURE_KEYS.length);
  });

  it("defaults OFF when no row exists (fail closed)", () => {
    expect(flagDefaultEnabled(KEY)).toBe(false);
    expect(defaultsBlock(KEY)).toContain("enabled: false");
  });

  it("leaves every existing module's missing-row default ON, as before", () => {
    for (const key of MODULE_FEATURE_KEYS) {
      expect(flagDefaultEnabled(key), key).toBe(true);
    }
  });
});

describe("the admin features page shows the switch safely (T047)", () => {
  it("labels the switch for the admin", () => {
    expect(features).toMatch(
      /clubs_may_create_leagues:\s*\{[\s\S]{0,240}?label:\s*"Clubs may create leagues"/,
    );
  });

  it("treats a missing row as the registry default, not as ON", () => {
    expect(features).toMatch(/row\?\.enabled \?\? flagDefaultEnabled\(k\)/);
    expect(features).not.toMatch(/row\?\.enabled \?\? true/);
  });

  it("bulk enable and disable write module keys only", () => {
    expect(features).toMatch(/const rows = MODULE_FEATURE_KEYS\.map/);
    expect(features).toMatch(/for \(const k of MODULE_FEATURE_KEYS\) \{\s*update\(k, \{ enabled \}\);/);
  });

  it("the module count excludes the policy switch", () => {
    expect(features).toMatch(/MODULE_FEATURE_KEYS\.filter\(\(k\) => draft\[k\]\.enabled\)/);
    expect(features).toMatch(/of \{MODULE_FEATURE_KEYS\.length\} modules live/);
  });

  it("sits under the /admin layout, whose beforeLoad guards every admin page", () => {
    expect(features).toMatch(/createFileRoute\("\/admin\/features"\)/);
    expect(existsSync(resolve(process.cwd(), "src/routes/admin.tsx"))).toBe(true);
    expect(read("src/routes/admin.tsx")).toMatch(/beforeLoad: async/);
  });
});

describe("the default block is explicit and documented (T047)", () => {
  it("names the switch's own DEFAULTS block with a status and a message", () => {
    expect(defaultsBlock(KEY)).toMatch(/status: "coming_soon"/);
    expect(defaultsBlock(KEY)).toMatch(/message: "/);
  });
});
