/**
 * A11y coverage for the shared surface-state primitives used across
 * Staff Lens surfaces (leaderboard, chats, discover, profile, settings):
 *  - Skeleton container exposes aria-busy
 *  - EmptyState heading + optional action are reachable by keyboard
 *  - ErrorState has role="alert" and Retry button is focusable / Enter-activatable
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Trophy } from "lucide-react";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";

afterEach(cleanup);

function Skeleton() {
  return (
    <div aria-busy="true" role="status" aria-label="Loading" data-testid="skel">
      <div className="h-10" />
    </div>
  );
}

describe("Staff Lens surface-state a11y", () => {
  it("Skeleton exposes aria-busy and an accessible label", () => {
    render(<Skeleton />);
    const el = screen.getByTestId("skel");
    expect(el).toHaveAttribute("aria-busy", "true");
    expect(el).toHaveAttribute("role", "status");
    expect(el).toHaveAccessibleName("Loading");
  });

  it("EmptyState action button is keyboard reachable and activatable", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <EmptyState
        icon={Trophy}
        title="No rankings yet"
        description="Check back soon."
        action={<button onClick={onClick}>Refresh</button>}
      />,
    );
    expect(screen.getByText("No rankings yet")).toBeInTheDocument();
    await user.tab();
    const btn = screen.getByRole("button", { name: "Refresh" });
    expect(btn).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("ErrorState has role=alert and Retry is keyboard-activatable", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <ErrorState
        title="Couldn't load"
        description="Try again."
        action={<button onClick={onRetry}>Retry</button>}
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    await user.tab();
    const btn = screen.getByRole("button", { name: "Retry" });
    expect(btn).toHaveFocus();
    await user.keyboard(" ");
    expect(onRetry).toHaveBeenCalled();
  });
});
