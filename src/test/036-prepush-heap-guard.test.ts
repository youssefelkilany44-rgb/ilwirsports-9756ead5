import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Spec036 Windows TypeScript pre-push memory guard", () => {
  it("keeps real typechecking enabled with the proven 8GB Node heap", () => {
    const source = readFileSync(resolve(__dirname, "../../scripts/pre-push-main-guard.cjs"), "utf8");
    expect(source).toContain("node_modules/typescript/bin/tsc --noEmit");
    expect(source).toContain('NODE_OPTIONS: "--max-old-space-size=8192"');
    expect(source).not.toMatch(/sh\(.*tsc.*--noEmit.*\)\s*;\s*ok\(/);
  });
});
