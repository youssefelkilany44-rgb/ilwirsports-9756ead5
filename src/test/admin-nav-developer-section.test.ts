import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("src/routes/admin.tsx", "utf8");
const section = (label: string) => {
  const i = src.indexOf(`label: "${label}",\n    purpose`);
  const j = src.indexOf("\n  },", i);
  return src.slice(i, j);
};

describe("admin nav: Developer section", () => {
  it("keeps everyday ops visible and moves diagnostics under Developer", () => {
    const ops = section("Ops");
    const dev = section("Developer");
    for (const r of ["/admin/errors", "/admin/perf", "/admin/audit-log", "/admin/email-health"]) expect(ops).toContain(r);
    for (const r of ["/admin/debug", "/admin/xp-audit", "/admin/push-diagnostics", "/admin/permissions-test"]) {
      expect(dev).toContain(r);
      expect(ops).not.toContain(r);
    }
  });
  it("collapses only the Developer section by default", () => {
    expect(src).toContain('const isDiag = section.label === "Developer";');
  });
});
