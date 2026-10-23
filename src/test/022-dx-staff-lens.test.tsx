/**
 * 022 / lane DX / T152 — staff lens (FR-078).
 *
 * Four properties have to hold together, and each has failed somewhere before:
 *  - the lens is OFF unless the user is staff AND the admin kill switch is ON AND
 *    this browser opted in;
 *  - the kill switch can always take it away;
 *  - the first time it turns on, one sentence explains what changed;
 *  - and there is a way back to the member view without hunting for the toggle.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";

// 022 W5: these components now read t() from useI18n. Pin the locale to English.
vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    useI18n: () => ({
      locale: "en",
      dir: "ltr",
      setLocale: () => {},
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
    }),
  };
});

const state = vi.hoisted(() => ({
  enabled: true,
  isStaff: true,
  killSwitchEnabled: true,
  actionsToday: 3,
  setEnabled: vi.fn(),
  toggle: vi.fn(),
}));

vi.mock("@/hooks/use-staff-lens", () => ({ useStaffLens: () => state }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => (
    <a href="/admin" {...rest}>
      {children}
    </a>
  ),
}));

const { StaffLensBanner } = await import("@/components/staff/StaffLensBanner");
const { StaffLensToggle } = await import("@/components/staff/StaffLensToggle");

beforeEach(() => {
  state.enabled = true;
  state.isStaff = true;
  state.killSwitchEnabled = true;
  state.actionsToday = 3;
  state.setEnabled.mockClear();
  window.localStorage.clear();
});
afterEach(cleanup);

describe("the banner", () => {
  it("renders nothing when the lens is off", () => {
    state.enabled = false;
    render(<StaffLensBanner />);
    expect(screen.queryByTestId("staff-lens-banner")).toBeNull();
  });

  it("shows the strip and the action count when the lens is on", () => {
    render(<StaffLensBanner />);
    expect(screen.getByTestId("staff-lens-banner")).toBeTruthy();
    expect(screen.getByText(/3 actions today/)).toBeTruthy();
  });

  it("offers a way back to the member view", () => {
    render(<StaffLensBanner />);
    fireEvent.click(screen.getByTestId("staff-lens-back"));
    expect(state.setEnabled).toHaveBeenCalledWith(false);
  });
});

describe("the first-use explainer", () => {
  it("appears the first time the lens is on", () => {
    render(<StaffLensBanner />);
    expect(screen.getByTestId("staff-lens-explainer")).toBeTruthy();
    expect(screen.getByText(/Nobody else sees them/)).toBeTruthy();
  });

  it("stays dismissed once acknowledged", () => {
    render(<StaffLensBanner />);
    fireEvent.click(screen.getByText("Got it"));
    expect(window.localStorage.getItem("ilwir.staff_lens_explained")).toBe("1");
    expect(screen.queryByTestId("staff-lens-explainer")).toBeNull();
  });

  it("does not appear again on a later visit", () => {
    window.localStorage.setItem("ilwir.staff_lens_explained", "1");
    render(<StaffLensBanner />);
    expect(screen.queryByTestId("staff-lens-explainer")).toBeNull();
  });
});

describe("the toggle", () => {
  it("is a pill switch with aria-pressed", () => {
    render(<StaffLensToggle />);
    const button = screen.getByRole("button");
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.textContent).toMatch(/Lens ON/);
  });

  it("is hidden from a non-staff user", () => {
    state.isStaff = false;
    render(<StaffLensToggle />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("cannot be turned on while the admin kill switch is off", () => {
    state.killSwitchEnabled = false;
    state.enabled = false;
    render(<StaffLensToggle />);
    const button = screen.getByRole("button") as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toMatch(/disabled by admin/i);
  });
});

describe("the lens is not client-only", () => {
  it("derives enabled from staff status AND the kill switch AND the local opt-in", () => {
    const hook = readFileSync("src/hooks/use-staff-lens.ts", "utf8");
    // The single derivation: all three conditions, ANDed. Any one alone is a leak.
    expect(hook).toMatch(/enabled:\s*isStaff\s*&&\s*killSwitchEnabled\s*&&\s*optedIn/);
    expect(hook).toMatch(/readEnabled\(\)/);
  });

  it("asks the server who the caller is instead of trusting a client flag", () => {
    const hook = readFileSync("src/hooks/use-staff-lens.ts", "utf8");
    expect(hook).toContain("getMyStaffStatus");
  });
});
