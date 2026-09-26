/**
 * AuthBootGate UI states.
 *
 * Verifies that the shared gate used by /admin and /onboarding shells:
 *   1. Renders the loading view while authBoot is hydrating.
 *   2. Renders the protected children only after authBoot.ready() resolves.
 *   3. Surfaces a clear error UI (with retry) when authBoot.ready() rejects.
 *
 * This is the unit-level regression for the requirement that protected UI
 * never renders before authBoot is ready and that boot failures show a
 * clear message instead of a blank screen or a flash of admin chrome.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, act } from "@testing-library/react";
import React from "react";

type Listener = (s: {
  ready: boolean;
  user: unknown;
  session: unknown;
  optimisticUser: unknown;
}) => void;

let state = { ready: false, user: null, session: null, optimisticUser: null };
const listeners = new Set<Listener>();
let readyResolve: (() => void) | null = null;
let readyReject: ((e: Error) => void) | null = null;

function setReady(v: boolean) {
  state = { ...state, ready: v };
  listeners.forEach((l) => l(state));
}

vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => state,
    subscribe: (fn: Listener) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    ready: () =>
      new Promise<void>((res, rej) => {
        readyResolve = () => {
          setReady(true);
          res();
        };
        readyReject = (e) => rej(e);
      }),
  },
}));

vi.mock("@/components/ui/loading", () => ({
  FullPageLoader: ({ label }: { label?: string }) => (
    <div data-testid="full-loader">{label ?? "Loading"}</div>
  ),
}));

// Import AFTER mocks so the gate picks them up.
import { AuthBootGate } from "@/components/auth/AuthBootGate";

describe("<AuthBootGate />", () => {
  beforeEach(() => {
    state = { ready: false, user: null, session: null, optimisticUser: null };
    listeners.clear();
    readyResolve = null;
    readyReject = null;
  });
  afterEach(() => cleanup());

  it("catches readiness between render and subscription instead of leaving the shell loading", () => {
    function Shell() {
      React.useLayoutEffect(() => setReady(true), []);
      return <AuthBootGate><div data-testid="protected">SECRET</div></AuthBootGate>;
    }
    render(<Shell />);
    expect(screen.queryByTestId("auth-boot-loading")).toBeNull();
    expect(screen.getByTestId("protected")).toBeInTheDocument();
  });

  it("shows the loading UI while authBoot is not ready and hides children", () => {
    render(
      <AuthBootGate label="Loading admin">
        <div data-testid="protected">SECRET</div>
      </AuthBootGate>,
    );
    expect(screen.getByTestId("auth-boot-loading")).toBeTruthy();
    expect(screen.queryByTestId("protected")).toBeNull();
    expect(screen.getByTestId("full-loader").textContent).toBe("Loading admin");
  });

  it("renders children once authBoot.ready() resolves", async () => {
    render(
      <AuthBootGate>
        <div data-testid="protected">SECRET</div>
      </AuthBootGate>,
    );
    await act(async () => {
      readyResolve?.();
    });
    await waitFor(() => {
      expect(screen.getByTestId("protected")).toBeTruthy();
    });
    expect(screen.queryByTestId("auth-boot-loading")).toBeNull();
  });

  it("renders the error UI with a retry button when authBoot.ready() rejects", async () => {
    render(
      <AuthBootGate>
        <div data-testid="protected">SECRET</div>
      </AuthBootGate>,
    );
    await act(async () => {
      readyReject?.(new Error("boot exploded"));
    });
    await waitFor(() => {
      expect(screen.getByTestId("auth-boot-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("protected")).toBeNull();
    expect(screen.getByText(/boot exploded/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
  });
});
