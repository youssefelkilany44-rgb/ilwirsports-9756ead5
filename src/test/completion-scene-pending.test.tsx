/**
 * Regression: the create-session completion scene must never dismiss — and so
 * never navigate — while the create request is still in flight.
 *
 * Live defect this locks down: the scene opened on an `optimistic-<ts>` row and
 * auto-closed after 1700 ms regardless of the server response, routing the host
 * to `/sessions/optimistic-...` and rendering "Session not found".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { CompletionScene } from "@/components/ui/ilwir/CompletionScene";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("CompletionScene pending contract", () => {
  it("holds the auto-close timer while pending, then closes once cleared", () => {
    const onDone = vi.fn();
    const { rerender } = render(
      <CompletionScene
        open
        title="Friday night football is on."
        autoCloseMs={1700}
        pending
        pendingLabel="Securing your pitch…"
        onDone={onDone}
      />,
    );

    expect(screen.getByTestId("completion-pending")).toBeInTheDocument();
    expect(screen.getByText("Securing your pitch…")).toBeInTheDocument();

    // Far longer than the old 1700 ms window — must still not navigate.
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(onDone).not.toHaveBeenCalled();

    rerender(
      <CompletionScene
        open
        title="Friday night football is on."
        autoCloseMs={1700}
        pending={false}
        onDone={onDone}
      />,
    );
    expect(screen.queryByTestId("completion-pending")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1699);
    });
    expect(onDone).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("still auto-closes normally when it is never pending", () => {
    const onDone = vi.fn();
    render(<CompletionScene open title="Done" autoCloseMs={500} onDone={onDone} />);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("clears the timer on unmount so a stale onDone cannot fire", () => {
    const onDone = vi.fn();
    const { unmount } = render(
      <CompletionScene open title="Done" autoCloseMs={500} onDone={onDone} />,
    );
    unmount();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("sessions.new.tsx never routes on the optimistic id", () => {
  const source = fs.readFileSync(
    path.resolve(process.cwd(), "src/routes/sessions.new.tsx"),
    "utf8",
  );

  it("passes pending to the scene and navigates only from liveSessionId", () => {
    expect(source).toContain('pending={createOutcome !== "succeeded" && createOutcome !== "idle"}');
    expect(source).toContain("params: { sessionId: liveSessionId }");
  });

  it("guards navigation against a non-uuid id", () => {
    expect(source).toMatch(/SESSION_ID_RE\.test\(liveSessionId\)/);
  });

  it("does not navigate with the completion id", () => {
    expect(source).not.toContain("sessionId: completion.id");
  });
});

describe("Spec036 A115 — mobile completion scene overlay", () => {
  it("portals outside transformed route parents and locks underlying page scroll", () => {
    document.body.style.overflow = "";
    const { container, unmount } = render(
      <CompletionScene open pending title="Saving your session" calm
        pendingLabel="Checking server confirmation" />,
    );
    expect(container.querySelector(".fixed.inset-0")).toBeNull();
    expect(document.body.querySelector(".fixed.inset-0")).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });
});
