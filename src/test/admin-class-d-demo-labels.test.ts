import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Spec 009 T011 / FR-002 / SC-002: Class-D Demo Surfaces Labelled on Screen.
 *
 * Requirements:
 * - Label every class-D surface on screen as demo or placeholder.
 * - src/routes/admin.security-findings.tsx is intentionally localStorage / manual mock register and must say so.
 * - Negative control: A surface backed by localStorage or mock registers without a visible demo label fails.
 */

describe("Spec 009 T011: Class-D Demo Surfaces Labelled On Screen", () => {
  it("admin.security-findings.tsx carries prominent Class-D Demo / Local Register banner and badge", () => {
    const content = readFileSync("src/routes/admin.security-findings.tsx", "utf8");

    // Must carry data-testid markers
    expect(content).toContain('data-testid="class-d-demo-banner"');
    expect(content).toContain('data-testid="class-d-badge"');

    // Must explicitly declare Demo / Local Register
    expect(content).toContain("Class-D Demo / Local Register");
    expect(content).toContain("Intentionally Local / Manual Tracker");

    // Must state data source honestly
    expect(content).toMatch(/backed by local state\/manual entries/);
  });

  it("negative control: an unlabelled demo surface without Class-D markers fails validation", () => {
    const unlabelledMockSurface = `
      export function UnlabelledDemo() {
        const data = localStorage.getItem("demo_findings");
        return <div><h1>Security Findings</h1><table><tbody><tr><td>CVE-123</td></tr></tbody></table></div>;
      }
    `;

    const hasDemoBanner = unlabelledMockSurface.includes('data-testid="class-d-demo-banner"');
    const hasDemoBadge = unlabelledMockSurface.includes('data-testid="class-d-badge"');
    const mentionsDemo = /class-d demo|demo \/ local register/i.test(unlabelledMockSurface);

    expect(hasDemoBanner).toBe(false);
    expect(hasDemoBadge).toBe(false);
    expect(mentionsDemo).toBe(false);

    // Guard function that validates any Class-D surface
    const validateClassDSurface = (source: string) => {
      if (!source.includes('data-testid="class-d-demo-banner"') || !source.includes('data-testid="class-d-badge"')) {
        throw new Error("Class-D surface lacks mandatory on-screen demo label and badge");
      }
      return true;
    };

    expect(() => validateClassDSurface(unlabelledMockSurface)).toThrow("Class-D surface lacks mandatory on-screen demo label and badge");
  });
});
