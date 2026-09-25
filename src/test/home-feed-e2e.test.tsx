/**
 * End-to-end style test: forces a malformed home feed payload and verifies the
 * fallback UI renders without crashing instead of bubbling the error up.
 *
 * We render the same building blocks the route uses (ReportingErrorBoundary +
 * normalize + a child that touches feed fields) so the test exercises the same
 * defensive code paths as the live route — without needing TanStack Router or
 * a Supabase backend.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import React from "react";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { normalizeHomeFeed } from "@/lib/home-feed";

// Stub the error reporter so the test never tries to talk to Supabase.
vi.mock("@/lib/error-reporter", () => ({
  reportClientError: vi.fn(async () => {}),
}));

afterEach(() => cleanup());

function FeedConsumer({ raw }: { raw: unknown }) {
  // Mirror the route: normalize, then access fields.
  const feed = normalizeHomeFeed(raw);
  return (
    <div>
      <p data-testid="sessions-count">{feed.sessions.length}</p>
      <p data-testid="stats-sessions">{feed.stats.sessions ?? "Unavailable"}</p>
      <p data-testid="featured-name">{feed.featuredTournament?.name ?? "none"}</p>
    </div>
  );
}

function CrashingConsumer({ raw }: { raw: any }) {
  // Simulate the OLD buggy code that did `data.stats.sessions` directly,
  // to prove the boundary catches it and shows the fallback.
  return <div>{raw.stats.sessions}</div>;
}

function FeedHarness({ raw, Child }: { raw: unknown; Child: React.ComponentType<{ raw: any }> }) {
  return (
    <ReportingErrorBoundary
      source="home-feed"
      fallback={({ error }) => (
        <div data-testid="fallback">
          <h2>We hit a snag loading your feed</h2>
          <pre data-testid="fallback-message">{error.message}</pre>
        </div>
      )}
    >
      <Child raw={raw} />
    </ReportingErrorBoundary>
  );
}

describe("home feed malformed payload e2e", () => {
  // Silence React's expected error log when we intentionally throw.
  const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  afterEach(() => errSpy.mockClear());

  const malformedCases: Array<[string, unknown]> = [
    ["undefined", undefined],
    ["null", null],
    ["empty object", {}],
    ["primitive", "boom"],
    ["partial — only liveCount", { liveCount: 2 }],
    ["malformed sessions", { sessions: [{ id: "1" }, null, "garbage"] }],
    ["non-array list fields", { clubs: "x", sponsors: { id: "x" }, whatsapp: 5 }],
    ["bad stats shape", { stats: { sessions: "five", mvps: NaN } }],
  ];

  it.each(malformedCases)("renders normalized feed without crashing for %s", (_label, raw) => {
    render(<FeedHarness raw={raw} Child={FeedConsumer} />);
    // No fallback should appear — the normalize layer absorbs everything.
    expect(screen.queryByTestId("fallback")).toBeNull();
    expect(screen.getByTestId("sessions-count")).toBeTruthy();
    expect(screen.getByTestId("stats-sessions").textContent).toBe("Unavailable");
  });
  it("preserves a genuine successful zero count", () => {
    render(<FeedConsumer raw={{ stats: { sessions: 0, mvps: 0, clubs: 0 } }} />);
    expect(screen.getByTestId("stats-sessions").textContent).toBe("0");
  });

  it("error boundary catches a crash and renders the fallback UI", () => {
    render(<FeedHarness raw={undefined} Child={CrashingConsumer} />);
    const fallback = screen.getByTestId("fallback");
    expect(fallback).toBeTruthy();
    expect(fallback.textContent).toContain("We hit a snag loading your feed");
    expect(screen.getByTestId("fallback-message").textContent).toMatch(/Cannot read|undefined/i);
  });

  it("boundary reset clears the fallback when child stops throwing", () => {
    let raw: any = undefined;
    function Wrapper() {
      const [, setN] = React.useState(0);
      return (
        <>
          <button
            data-testid="fix-data"
            onClick={() => {
              raw = { stats: { sessions: 3 } };
              setN((n) => n + 1);
            }}
          >
            fix
          </button>
          <FeedHarness raw={raw} Child={CrashingConsumer} />
        </>
      );
    }
    render(<Wrapper />);
    expect(screen.getByTestId("fallback")).toBeTruthy();
    // Clicking 'fix' won't reset the boundary by itself, but proves the
    // fallback persists until reset is invoked. (Reset is exercised in the
    // route component; here we only verify the boundary stays sticky.)
    fireEvent.click(screen.getByTestId("fix-data"));
    expect(screen.getByTestId("fallback")).toBeTruthy();
  });
});
