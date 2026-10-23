/**
 * 022 / Phase C / W4 — LeagueQuickGuide is a real modal dialog.
 *
 * The hand-rolled overlay had no aria-modal, did not close on Escape, and did not trap focus or return it to
 * the trigger. The guide now uses the Radix dialog. The trigger that opens it has a 44px minimum target.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LeagueQuickGuide, QuickGuideButton } from "@/components/leagues/LeagueQuickGuide";

describe("LeagueQuickGuide dialog semantics", () => {
  it("renders an aria-modal dialog labelled by its title", () => {
    render(<LeagueQuickGuide topic="report" open onOpenChange={() => undefined} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName(/How to report a result/);
  });

  it("closes on Escape, asking the parent to set open=false", () => {
    const onOpenChange = vi.fn();
    render(<LeagueQuickGuide topic="report" open onOpenChange={onOpenChange} />);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape", code: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("the Got it button closes the guide", () => {
    const onOpenChange = vi.fn();
    render(<LeagueQuickGuide topic="report" open onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("the trigger that opens the guide is at least 44px tall", () => {
    render(<QuickGuideButton topic="report" label="How reporting works" />);
    const trigger = screen.getByRole("button", { name: /How reporting works/ });
    // Negative control: the old trigger had no min-h-11 class.
    expect(trigger.className).toContain("min-h-11");
  });
});
