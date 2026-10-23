import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("T024 / T025 — MCP Capability Matrix & Service Role Invariant", () => {
  const toolsDir = path.resolve(__dirname, "../lib/mcp/tools");
  const matrixPath = path.resolve(__dirname, "../../specs/005-mcp-staff-operations/capability-matrix.md");

  const toolFiles = fs
    .readdirSync(toolsDir)
    .filter((f) => f.endsWith(".ts") && !f.startsWith("_"));

  const matrixContent = fs.readFileSync(matrixPath, "utf8");

  it("T024 — every MCP tool file has a row in capability-matrix.md", () => {
    for (const file of toolFiles) {
      expect(matrixContent, `Missing capability-matrix entry for file: ${file}`).toContain(`\`${file}\``);
    }
  });

  it("T025 — every tool using supabaseServiceRole() enforces requireAdmin or requireStaff with early return", () => {
    for (const file of toolFiles) {
      const fullPath = path.join(toolsDir, file);
      const code = fs.readFileSync(fullPath, "utf8");

      if (code.includes("supabaseServiceRole(")) {
        // The failed-guard branch must return: `if (!g.ok) return ...`, a block whose first return sits inside
        // `if (!guard.ok) { ... }` (admin-errors.ts), or `if ("error" in guard) return` (admin-session-action.ts;
        // requireStaff failures carry `error`, successes do not). A bare check with no return does not match.
        const earlyReturnOnGuardFailure =
          /if\s*\(!g\.ok\)\s*(?:return|\{[^}]*?\breturn\b)|if\s*\(!guard\.ok\)\s*(?:return|\{[^}]*?\breturn\b)|if\s*\(\s*"error"\s+in\s+(?:g|guard)\s*\)\s*return/;
        const hasAdminGuard = code.includes("requireAdmin(ctx)") && earlyReturnOnGuardFailure.test(code);
        const hasStaffGuard = code.includes("requireStaff(ctx") && earlyReturnOnGuardFailure.test(code);

        expect(
          hasAdminGuard || hasStaffGuard,
          `File ${file} calls supabaseServiceRole() without an enforced requireAdmin/requireStaff guard early return!`,
        ).toBe(true);
      }
    }
  });
});

