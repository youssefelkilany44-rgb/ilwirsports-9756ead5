import { describe, it, expect } from "vitest";
import { getFriendlyDataError } from "@/lib/data-errors";
import matrix from "../../tests/security/role-matrix.json";

// Regression iterates over the shared role-matrix config so adding a new
// SECDEF function only requires editing tests/security/role-matrix.json.
describe("SECURITY DEFINER error mapping (role-matrix driven)", () => {
  for (const { raw, code } of matrix.errorMappings) {
    it(`maps "${raw}" → ${code}`, () => {
      const mapped = getFriendlyDataError(new Error(raw));
      expect(mapped.code).toBe(code);
      expect(mapped.userMessage.length).toBeGreaterThan(0);
      expect(mapped.userMessage).not.toMatch(/permission denied for/i);
    });
  }
});
