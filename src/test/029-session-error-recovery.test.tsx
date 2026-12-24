// @vitest-environment happy-dom
/**
 * 029 T020 / FR-005 — a session failure must resolve to one honest, distinct
 * state instead of a single generic error.
 *
 * The route composes two real, exported units:
 *   - `classifySessionDetail` (src/lib/session-detail-state.ts) turns a
 *     react-query result into exactly one settled state.
 *   - `ReportingErrorBoundary` (src/components/ReportingErrorBoundary.tsx)
 *     isolates an unrelated section failure and exposes a working reset.
 *
 * These tests assert the real behaviour of those units; they do not mount the
 * full route (which needs a live router and server functions) and they never
 * widen RLS or read private content.
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("@/lib/error-reporter", () => ({ reportClientError: vi.fn().mockResolvedValue(undefined) }));

import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import {
  SESSION_DETAIL_SETTLE_DEADLINE_MS,
  classifySessionDetail,
  shouldShowAuthWall,
  type ClassifySessionDetailInput,
} from "@/lib/session-detail-state";
import { sessionRecoveryCopy } from "@/components/sessions/SessionDetailParts";

const base: ClassifySessionDetailInput = {
  isLoading: false,
  isError: false,
  error: null,
  payload: undefined,
  hasLastGood: false,
  missStreak: 0,
  online: true,
  msSinceMount: 0,
};

const classify = (over: Partial<ClassifySessionDetailInput>) =>
  classifySessionDetail({ ...base, ...over });

afterEach(cleanup);

describe("029 session detail failure states", () => {
  it("separates a missing session from an unavailable one", () => {
    // Missing: the server answered, the row is genuinely absent.
    expect(classify({ payload: { session: null, error: "NOT_FOUND" }, missStreak: 2 })).toEqual({
      kind: "NOT_FOUND",
    });

    // Unavailable: the query itself rejected. It must NOT read as missing.
    const unavailable = classify({ isError: true, error: new Error("boom") });
    expect(unavailable.kind).toBe("RETRYABLE_ERROR");
    expect(unavailable).not.toEqual({ kind: "NOT_FOUND" });

    // Restricted: a private/invite-only session is a route-level wall, driven by
    // the auth answer — never fabricated from the detail payload.
    expect(shouldShowAuthWall({ authConfirmed: true, authUser: null })).toBe(true);
    expect(shouldShowAuthWall({ authConfirmed: true, authUser: { id: "u1" } })).toBe(false);
    // Auth still resolving is NOT anonymous: hold, do not wall.
    expect(shouldShowAuthWall({ authConfirmed: false, authUser: null })).toBe(false);
  });

  it("settles a genuine NOT_FOUND at once but never settles LOADING past the deadline", () => {
    // 24 Dec: the server's settled NOT_FOUND answer is an expected state (a
    // cancelled session is hidden from non-hosts by RLS), so it goes straight
    // to the "session isn't here" card instead of holding a skeleton.
    expect(classify({ payload: { session: null, error: "NOT_FOUND" }, missStreak: 1 })).toEqual({
      kind: "NOT_FOUND",
    });

    // Negative control: the indefinite skeleton is unreachable by construction.
    const late = classify({
      isLoading: true,
      payload: { session: null, error: "NOT_FOUND" },
      missStreak: 1,
      msSinceMount: SESSION_DETAIL_SETTLE_DEADLINE_MS + 1,
    });
    expect(late.kind).not.toBe("LOADING");
    expect(late).toEqual({ kind: "NOT_FOUND" });

    const lateNoPayload = classify({
      isLoading: true,
      msSinceMount: SESSION_DETAIL_SETTLE_DEADLINE_MS + 1,
    });
    expect(lateNoPayload.kind).toBe("RETRYABLE_ERROR");
  });

  it("reads a dropped connection as offline, not as a server error", () => {
    expect(classify({ isError: true, online: false }).kind).toBe("OFFLINE");
    expect(classify({ payload: { session: null, error: "QUERY_FAILED" }, online: false })).toEqual({
      kind: "OFFLINE",
    });
  });

  it("treats misconfiguration as terminal and unknown codes as terminal, never loading", () => {
    expect(classify({ payload: { session: null, error: "CONFIG_MISSING" } })).toEqual({
      kind: "TERMINAL_ERROR",
      errorId: "CONFIG_MISSING",
    });
    expect(classify({ payload: { session: null, error: "SOMETHING_NEW" } })).toEqual({
      kind: "TERMINAL_ERROR",
      errorId: "SOMETHING_NEW",
    });
  });

  it("gives every recovery state distinct, non-generic copy", () => {
    const kinds = [
      "NOT_FOUND",
      "OFFLINE",
      "RETRYABLE_ERROR",
      "TERMINAL_ERROR",
      "AUTH_REQUIRED",
      "PRIVATE_OR_INVITE_REQUIRED",
    ] as const;
    const titles = kinds.map((kind) => sessionRecoveryCopy(kind).title);
    expect(new Set(titles).size).toBe(kinds.length);
    for (const kind of kinds) {
      const copy = sessionRecoveryCopy(kind);
      expect(copy.title.length).toBeGreaterThan(0);
      expect(copy.body.length).toBeGreaterThan(0);
      // Authored copy only: no backend code or stack fragment leaks through.
      expect(copy.body).not.toMatch(/QUERY_FAILED|SERVICE_FAILED|CONFIG_MISSING|PostgREST/);
    }
  });

  it("isolates an unrelated section failure and recovers on retry", () => {
    let shouldThrow = true;
    function Flaky() {
      if (shouldThrow) throw new Error("section blew up");
      return <p>section content</p>;
    }

    render(
      <ReportingErrorBoundary
        source="session-detail:roster"
        fallback={({ reset }) => (
          <div role="alert" data-session-section-error="roster">
            <span>Roster couldn&apos;t load right now.</span>
            <button type="button" onClick={reset}>
              Retry
            </button>
          </div>
        )}
      >
        <Flaky />
      </ReportingErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Roster couldn't load right now.");
    expect(screen.queryByText("section content")).not.toBeInTheDocument();

    // The retry must actually re-mount the section, not just hide the alert.
    shouldThrow = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByText("section content")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
