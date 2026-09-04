import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

/**
 * 009 T036 (class-D half): the `admin.security-findings` demo label must
 * render AT RUNTIME, not just exist in source. The prior guard
 * (`admin-class-d-demo-labels.test.ts`) only `readFileSync` + `toContain`s
 * the file — it would pass if the banner were behind a `false` flag or
 * unreachable JSX. This suite mounts the REAL page component in happy-dom
 * and asserts the banner + badge are VISIBLE with their honest copy.
 */

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => async () => ({
    findings: [],
    findingsTotal: 0,
    warnings: [],
    warningsTotal: 0,
    meta: { status: "ok", detail: "test" },
  }),
}));

vi.mock("@/lib/admin-security-findings.functions", () => ({
  listSecurityFindings: () => ({}),
  addSecurityFinding: () => ({}),
  updateSecurityFinding: () => ({}),
  deleteSecurityFinding: () => ({}),
  addLinterWarning: () => ({}),
  deleteLinterWarning: () => ({}),
  setSecurityScanMeta: () => ({}),
}));

vi.mock("@/lib/admin-security-access.functions", () => ({
  logSecurityFindingsAccess: async () => ({}),
}));

vi.mock("@/components/admin/AdminSurfaceGuide", () => ({
  AdminSurfaceGuide: () => null,
}));

import { Route } from "@/routes/admin.security-findings";

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Component = (Route.options as any).component;
  expect(Component).toBeTruthy();
  render(
    <QueryClientProvider client={qc}>
      <Component />
    </QueryClientProvider>,
  );
}

describe("T036: class-D demo label renders at runtime", () => {
  afterEach(() => cleanup());

  it("the demo banner is visible with badge + honest data-source copy", async () => {
    mount();
    const banner = await screen.findByTestId("class-d-demo-banner");
    expect(banner).toBeTruthy();
    expect(banner.textContent).toContain("Class-D Demo / Local Register");
    expect(banner.textContent).toContain("Intentionally Local / Manual Tracker");
    expect(banner.textContent).toMatch(/does not.*execute live automated vulnerability scans/);
    const badge = screen.getByTestId("class-d-badge");
    expect(badge.textContent).toContain("Class-D Demo / Local Register");
  });

  it("control: the banner renders even with zero findings (not gated on data)", async () => {
    mount();
    const banner = await screen.findByTestId("class-d-demo-banner");
    // Empty register must read as "nothing recorded", never as clean bill.
    expect(document.body.textContent).toMatch(/nothing has been recorded/i);
    expect(banner.textContent).toContain("Class-D Demo");
  });
});
