/**
 * Verifies the project ESLint config's `no-restricted-syntax` rule:
 *  - warns on `console.error` / `console.log` in regular source files
 *  - emits the exact reporter-guidance message
 *  - stays silent for every whitelisted path
 *
 * Uses the real `eslint.config.js` (flat config) via the ESLint Node API
 * so the test breaks if anyone weakens the rule or shrinks the
 * whitelist by accident.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { ESLint } from "eslint";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

const FIXTURE_SRC = `
export function boom() {
  console.error("nope", new Error("x"));
  console.log("hi");
}
`;

const WHITELIST_CASES: Array<{ label: string; filePath: string }> = [
  { label: "central client reporter", filePath: "src/lib/error-reporter.ts" },
  { label: "central server reporter", filePath: "src/lib/error-reporter.server.ts" },
  { label: "src/test *.test.ts", filePath: "src/test/example.test.ts" },
  { label: "src/test *.test.tsx", filePath: "src/test/example.test.tsx" },
  { label: "src/test *.spec.ts", filePath: "src/test/example.spec.ts" },
  { label: "co-located *.spec.tsx", filePath: "src/components/Thing.spec.tsx" },
  { label: "__tests__ folder", filePath: "src/foo/__tests__/bar.ts" },
  { label: "e2e/", filePath: "e2e/sample.spec.ts" },
  { label: "scripts/", filePath: "scripts/foo.mjs" },
  { label: "*.dev.ts", filePath: "src/utils/debug.dev.ts" },
];

const DENY_CASES: Array<{ label: string; filePath: string }> = [
  { label: "regular component", filePath: "src/components/Thing.tsx" },
  { label: "regular hook", filePath: "src/hooks/use-thing.ts" },
  { label: "server fn module", filePath: "src/lib/foo.functions.ts" },
];

let eslint: ESLint;

beforeAll(() => {
  eslint = new ESLint({ cwd: ROOT, overrideConfigFile: path.join(ROOT, "eslint.config.js") });
});

async function lint(filePath: string, source = FIXTURE_SRC) {
  const [result] = await eslint.lintText(source, { filePath: path.join(ROOT, filePath) });
  return result.messages.filter((m) => m.ruleId === "no-restricted-syntax");
}

describe("eslint no-restricted-syntax: console -> reporter", { timeout: 60000 }, () => {
  describe("DENY (warns) for regular source files", () => {
    for (const { label, filePath } of DENY_CASES) {
      it(`${label} (${filePath}) reports both warnings`, async () => {
        const msgs = await lint(filePath);
        expect(msgs).toHaveLength(2);
        expect(msgs.every((m) => m.severity === 1)).toBe(true);

        const errMsg = msgs.find((m) => /console\.error/i.test(m.message));
        expect(errMsg?.message).toContain("reportClientError()");
        expect(errMsg?.message).toContain("reportServerError()");

        const logMsg = msgs.find((m) => /console\.log/i.test(m.message));
        expect(logMsg?.message).toContain("banned in production code");
      }, 60_000);
    }
  });

  describe("ALLOW (silent) for whitelisted paths", () => {
    for (const { label, filePath } of WHITELIST_CASES) {
      it(`${label} (${filePath}) has no warnings`, async () => {
        const msgs = await lint(filePath);
        expect(msgs).toEqual([]);
      }, 60_000);
    }
  });
});
