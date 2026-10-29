/**
 * 026 T044 — the snapshot strip renders every state honestly.
 *
 * The pure states are covered in `026-companion-snapshot.test.ts`. This file
 * covers the one thing that suite cannot: that each state reaches the screen
 * with the right words, and that a missing or unreadable snapshot never
 * blanks the strip.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { CompanionSnapshotNote } from "@/components/profile/CompanionSnapshotNote";

afterEach(cleanup);

describe("026 T044 — CompanionSnapshotNote", () => {
  it("says there is no snapshot yet instead of rendering nothing", () => {
    render(<CompanionSnapshotNote view={{ state: "none" }} loading={false} />);
    expect(screen.getByTestId("companion-snapshot-none")).toHaveTextContent(
      /no coaching snapshot yet/i,
    );
  });

  it("shows the headline and focus for a fresh snapshot", () => {
    render(
      <CompanionSnapshotNote
        view={{
          state: "ok",
          generatedAt: "2026-10-29T10:00:00Z",
          data: { headline: "Steady week", focus: "Two sessions to go" },
        }}
        loading={false}
      />,
    );
    const strip = screen.getByTestId("companion-snapshot");
    expect(strip).toHaveAttribute("data-snapshot-state", "ok");
    expect(strip).toHaveTextContent("Steady week");
    expect(strip).toHaveTextContent("Two sessions to go");
    expect(strip).not.toHaveTextContent(/days old/i);
  });

  it("labels a stale snapshot with its age", () => {
    render(
      <CompanionSnapshotNote
        view={{
          state: "stale",
          generatedAt: "2026-10-01T10:00:00Z",
          ageDays: 28,
          data: { headline: "Old news" },
        }}
        loading={false}
      />,
    );
    const strip = screen.getByTestId("companion-snapshot");
    expect(strip).toHaveAttribute("data-snapshot-state", "stale");
    expect(strip).toHaveTextContent(/28 days old/i);
  });

  it("admits a malformed snapshot instead of guessing", () => {
    render(
      <CompanionSnapshotNote
        view={{ state: "malformed", reason: "Snapshot payload is not an object." }}
        loading={false}
      />,
    );
    expect(screen.getByTestId("companion-snapshot-malformed")).toHaveTextContent(
      /couldn't be read/i,
    );
    expect(screen.queryByTestId("companion-snapshot")).toBeNull();
  });

  it("renders nothing while the query is in flight", () => {
    const { container } = render(<CompanionSnapshotNote view={undefined} loading />);
    expect(container.textContent).toBe("");
  });

  it("NEGATIVE CONTROL: an ok state with no headline does not render an empty strip", () => {
    const { container } = render(
      <CompanionSnapshotNote
        view={{ state: "ok", generatedAt: "2026-10-29T10:00:00Z", data: {} }}
        loading={false}
      />,
    );
    expect(container.textContent).toBe("");
  });
});
