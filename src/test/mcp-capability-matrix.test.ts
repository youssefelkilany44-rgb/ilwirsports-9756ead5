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
        const hasAdminGuard =
          code.includes("requireAdmin(ctx)") &&
          /if\s*\(!g\.ok\)\s*return|if\s*\(!guard\.ok\)\s*return/.test(code);
        const hasStaffGuard =
          code.includes("requireStaff(ctx") &&
          /if\s*\(!g\.ok\)\s*return|if\s*\(!guard\.ok\)\s*return/.test(code);

        expect(
          hasAdminGuard || hasStaffGuard,
          `File ${file} calls supabaseServiceRole() without an enforced requireAdmin/requireStaff guard early return!`,
        ).toBe(true);
      }
    }
  });
});

