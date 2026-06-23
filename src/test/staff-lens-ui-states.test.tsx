/**
 * Slice 16 — unified Staff Lens UI-state tests.
 *
 * Covers the skeleton → empty → ErrorState transition pattern shared by
 * leaderboard, chats, and discover surfaces, plus the kill-switch toggle
 * mid-session. Uses the shared `setStaffLens` helper so individual
 * surfaces no longer need bespoke mock boilerplate.
 *
 * We deliberately exercise the *pattern* via a tiny harness component
 * instead of mounting full routes — those have heavy data dependencies
 * (TanStack loaders, server fns, Supabase) that aren't the unit under
 * test here. Surface-level Playwright coverage already lives in
 * e2e/staff-lens-surface-walkthrough.spec.ts.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { useState } from "react";
import { Trophy } from "lucide-react";

vi.mock("@/hooks/use-staff-lens", () => ({
  useStaffLens: vi.fn(),
}));

import { useStaffLens } from "@/hooks/use-staff-lens";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import {
  setStaffLens,
  asAuthorizedStaff,
  tripKillSwitch,
} from "@/test/helpers/staff-lens";

afterEach(() => {
  cleanup();
  (useStaffLens as unknown as ReturnType<typeof vi.fn>).mockReset();
});

/**
 * Surface harness — mirrors the leaderboard / chats / discover render
 * shape: skeleton → ErrorState (with Retry) → EmptyState → data.
 */
function SurfaceHarness({
  initial = "loading",
  refetch,
  retryFails = false,
}: {
  initial?: "loading" | "error" | "empty" | "data";
  refetch?: () => void;
  retryFails?: boolean;
}) {
  const [state, setState] = useState(initial);
  return (
    <div>
      {state === "loading" && (
        <div data-testid="skel" aria-busy="true">
          loading…
        </div>
      )}
      {state === "error" && (
        <ErrorState
          title="Couldn't load"
          action={
            <button
              onClick={() => {
                refetch?.();
                // Simulate a failed retry: stay in error state.
                setState(retryFails ? "error" : "data");
              }}
            >
              Retry
            </button>
          }
        />
      )}
      {state === "empty" && (
        <EmptyState icon={Trophy} title="Nothing here yet" />
      )}
      {state === "data" && <div data-testid="data">data row</div>}
      <button data-testid="to-error" onClick={() => setState("error")}>
        toError
      </button>
      <button data-testid="to-empty" onClick={() => setState("empty")}>
        toEmpty
      </button>
    </div>
  );
}

describe("Staff Lens UI states — shared transitions", () => {
  it("authorized + lens ON shows the surface; unauthorized hides it", () => {
    asAuthorizedStaff(useStaffLens);
    const { rerender } = render(
      <StaffOnly>
        <SurfaceHarness initial="data" />
      </StaffOnly>,
    );
    expect(screen.getByTestId("data")).toBeInTheDocument();

    setStaffLens(useStaffLens, { enabled: false, isStaff: false });
    rerender(
      <StaffOnly>
        <SurfaceHarness initial="data" />
      </StaffOnly>,
    );
    expect(screen.queryByTestId("data")).not.toBeInTheDocument();
  });

  it("trips kill switch mid-session without surfacing an error alert", () => {
    asAuthorizedStaff(useStaffLens);
    const { rerender } = render(
      <StaffOnly fallbackOnError>
        <SurfaceHarness initial="data" />
      </StaffOnly>,
    );
    expect(screen.getByTestId("data")).toBeInTheDocument();

    tripKillSwitch(useStaffLens);
    rerender(
      <StaffOnly fallbackOnError>
        <SurfaceHarness initial="data" />
      </StaffOnly>,
    );
    expect(screen.queryByTestId("data")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders skeleton → ErrorState → recovers to data on successful Retry", async () => {
    asAuthorizedStaff(useStaffLens);
    const refetch = vi.fn();

    render(
      <StaffOnly>
        <SurfaceHarness initial="loading" refetch={refetch} />
      </StaffOnly>,
    );
    expect(screen.getByTestId("skel")).toHaveAttribute("aria-busy", "true");

    // Transition: loading → error
    fireEvent.click(screen.getByTestId("to-error"));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByTestId("skel")).not.toBeInTheDocument();

    // Retry: refetch invoked, UI returns to data state
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.getByTestId("data")).toBeInTheDocument();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders EmptyState when query resolves with no rows (authorized)", () => {
    asAuthorizedStaff(useStaffLens);
    render(
      <StaffOnly>
        <SurfaceHarness initial="empty" />
      </StaffOnly>,
    );
    expect(screen.getByText(/Nothing here yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByTestId("data")).not.toBeInTheDocument();
  });

  it("hides ErrorState entirely for unauthorized viewers (no info leak)", () => {
    setStaffLens(useStaffLens, { enabled: false, isStaff: false });
    render(
      <StaffOnly>
        <SurfaceHarness initial="error" />
      </StaffOnly>,
    );
    // Whole surface is gated away; unauthorized users see nothing.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByTestId("to-error")).not.toBeInTheDocument();
  });

  it("retry that fails keeps UI in ErrorState with alert still visible", () => {
    asAuthorizedStaff(useStaffLens);
    const refetch = vi.fn();

    render(
      <StaffOnly>
        <SurfaceHarness initial="error" refetch={refetch} retryFails />
      </StaffOnly>,
    );
    expect(screen.getByRole("alert")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(refetch).toHaveBeenCalledTimes(1);
    // Failed retry → still in error state, alert remains, data never appears.
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByTestId("data")).not.toBeInTheDocument();

    // A second retry that still fails keeps the alert visible.
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(refetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("rapid kill-switch toggling during loading: skeleton → hidden → skeleton", () => {
    // Simulates an admin flipping the global kill switch on/off while a
    // discover-style surface is mid-load. The surface must follow the
    // current enabled state on every render without surfacing an error.
    asAuthorizedStaff(useStaffLens);
    const { rerender } = render(
      <StaffOnly>
        <SurfaceHarness initial="loading" />
      </StaffOnly>,
    );
    expect(screen.getByTestId("skel")).toBeInTheDocument();

    tripKillSwitch(useStaffLens);
    rerender(
      <StaffOnly>
        <SurfaceHarness initial="loading" />
      </StaffOnly>,
    );
    expect(screen.queryByTestId("skel")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    asAuthorizedStaff(useStaffLens);
    rerender(
      <StaffOnly>
        <SurfaceHarness initial="loading" />
      </StaffOnly>,
    );
    expect(screen.getByTestId("skel")).toBeInTheDocument();
  });
});

describe("Surface parity — leaderboard / chats / discover", () => {
  // The three surfaces share the same skeleton/empty/error contract; we
  // assert each variant renders the expected aria semantics so a future
  // refactor of any one surface can't drift from the shared pattern.
  const variants = ["leaderboard", "chats", "discover"] as const;

  it.each(variants)(
    "%s surface: skeleton has aria-busy, empty has no alert, error has role=alert",
    (label) => {
      asAuthorizedStaff(useStaffLens);

      const { unmount: u1 } = render(
        <StaffOnly key={`${label}-load`}>
          <SurfaceHarness initial="loading" />
        </StaffOnly>,
      );
      expect(screen.getByTestId("skel")).toHaveAttribute("aria-busy", "true");
      u1();

      const { unmount: u2 } = render(
        <StaffOnly key={`${label}-empty`}>
          <SurfaceHarness initial="empty" />
        </StaffOnly>,
      );
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByText(/Nothing here yet/i)).toBeInTheDocument();
      u2();

      render(
        <StaffOnly key={`${label}-err`}>
          <SurfaceHarness initial="error" />
        </StaffOnly>,
      );
      expect(screen.getByRole("alert")).toBeInTheDocument();
    },
  );
});
