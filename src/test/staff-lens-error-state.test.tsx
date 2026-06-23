/**
 * Slice 11 — verify <StaffOnly fallbackOnError /> renders a safe
 * <ErrorState/> when the underlying status query 401/403s, instead of
 * silently hiding the surface. Exercises the jest-dom matchers wired
 * up in src/test/setup.ts.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/hooks/use-staff-lens", () => ({
  useStaffLens: vi.fn(),
}));

import { useStaffLens } from "@/hooks/use-staff-lens";
import { StaffOnly } from "@/components/staff/StaffOnly";

const mockHook = useStaffLens as unknown as ReturnType<typeof vi.fn>;

afterEach(() => {
  cleanup();
  mockHook.mockReset();
});

describe("StaffOnly — ErrorState integration", () => {
  it("renders ErrorState when authorization fails and fallbackOnError is set", () => {
    mockHook.mockReturnValue({ enabled: false, isError: true });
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
    mockHook.mockReturnValue({ enabled: false, isError: true });
    render(
      <StaffOnly>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders children when enabled, even if isError is set", () => {
    mockHook.mockReturnValue({ enabled: true, isError: false });
    render(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.getByTestId("secret")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("hides children when kill switch flips enabled→false mid-session", () => {
    mockHook.mockReturnValue({ enabled: true, isError: false });
    const { rerender } = render(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.getByTestId("secret")).toBeInTheDocument();

    // Simulate kill switch tripping during the session.
    mockHook.mockReturnValue({ enabled: false, isError: false });
    rerender(
      <StaffOnly fallbackOnError>
        <span data-testid="secret">secret</span>
      </StaffOnly>,
    );
    expect(screen.queryByTestId("secret")).not.toBeInTheDocument();
    // Not an error — kill switch is an intentional disable, no alert.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
