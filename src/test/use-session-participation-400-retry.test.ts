/**
 * Verifies useSessionParticipation:
 *  - maps a PostgREST 400 response to a `bad_request` ParticipationError
 *  - surfaces a single toast whose action label is "Retry"
 *  - invoking the toast's Retry action triggers a re-fetch
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup, waitFor } from "@testing-library/react";

const fromMock = vi.fn();
const toastError = vi.fn();
let shouldFail = true;

vi.mock("sonner", () => ({
  toast: { error: (msg: string, opts?: unknown) => toastError(msg, opts) },
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  createSafeChannel: () => () => {},
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => {
      fromMock(...args);
      return {
        select: () => ({
          eq: () => ({
            in: async () =>
              shouldFail
                ? { count: null, error: { status: 400, code: "22P02", message: "invalid input syntax for type uuid" } }
                : { count: 7, error: null },
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }),
      };
    },
  },
}));

import { useSessionParticipation } from "@/hooks/use-session-participation";

const VALID = "11111111-2222-3333-4444-555555555555";

describe("useSessionParticipation PostgREST 400 → retry toast", () => {
  beforeEach(() => {
    fromMock.mockClear();
    toastError.mockClear();
    shouldFail = true;
  });
  afterEach(() => cleanup());

  it("maps 400 to bad_request and lets the user retry via the toast action", async () => {
    const { result } = renderHook(() => useSessionParticipation({ sessionId: VALID }));

    await waitFor(() => expect(result.current.error?.kind).toBe("bad_request"));
    expect(toastError).toHaveBeenCalledTimes(1);

    const opts = toastError.mock.calls[0][1] as { action: { label: string; onClick: () => void } };
    expect(opts.action.label).toBe("Retry");

    const callsBeforeRetry = fromMock.mock.calls.length;
    shouldFail = false;
    await act(async () => { opts.action.onClick(); });
    await waitFor(() => expect(fromMock.mock.calls.length).toBeGreaterThan(callsBeforeRetry));
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.joined).toBe(7);
  });
});
