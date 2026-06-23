/**
 * Slice 11 — verify <StaffOnly fallbackOnError /> renders a safe
 * <ErrorState/> when the underlying status query 401/403s, instead of
 * silently hiding the surface. Now uses the shared `setStaffLens` helper
 * to keep mock shape consistent across Staff Lens UI tests.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/hooks/use-staff-lens", () => ({
  useStaffLens: vi.fn(),
}));

import { useStaffLens } from "@/hooks/use-staff-lens";
import { StaffOnly } from "@/components/staff/StaffOnly";
import {
  setStaffLens,
  asAuthorizedStaff,
  tripKillSwitch,
} from "@/test/helpers/staff-lens";

afterEach(() => {
  cleanup();
  (useStaffLens as unknown as ReturnType<typeof vi.fn>).mockReset();
});

describe("StaffOnly — ErrorState integration", () => {
  it("renders ErrorState when authorization fails and fallbackOnError is set", () => {
    setStaffLens(useStaffLens, { enabled: false, isError: true });
    render(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText(/Staff Lens unavailable/i)).toBeInTheDocument();
  });

  it("hides silently when fallbackOnError is not set (legacy behaviour)", () => {
    setStaffLens(useStaffLens, { enabled: false, isError: true });
    render(
      <StaffOnly>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders children when enabled, even if isError is set", () => {
    asAuthorizedStaff(useStaffLens);
    render(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.getByTestId("secret")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides children when kill switch flips enabled→false mid-session", () => {
    asAuthorizedStaff(useStaffLens);
    const { rerender } = render(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.getByTestId("secret")).toBeInTheDocument();

    tripKillSwitch(useStaffLens);
    rerender(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    // Kill switch is intentional — not an error, so no alert.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
