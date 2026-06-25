/**
 * Verifies useSessionParticipation:
 *  - skips the PostgREST call when sessionId is not a valid UUID
 *  - fires a single toast for the invalid id
 *  - retries (calls supabase.from) once sessionId becomes a valid UUID
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, cleanup } from "@testing-library/react";

const fromMock = vi.fn();
const toastError = vi.fn();

vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));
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
            in: async () => ({ count: 3, error: null }),
            eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          }),
        }),
      };
    },
  },
}));

import { useSessionParticipation } from "@/hooks/use-session-participation";

const VALID = "11111111-2222-3333-4444-555555555555";

describe("useSessionParticipation UUID guard", () => {
  beforeEach(() => {
    fromMock.mockClear();
    toastError.mockClear();
  });
  afterEach(() => cleanup());

  it("skips the request and toasts once for non-UUID sessionId", async () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useSessionParticipation({ sessionId: id }),
      { initialProps: { id: "draft-abc" } },
    );
    await act(async () => { await Promise.resolve(); });
    expect(fromMock).not.toHaveBeenCalled();
    expect(result.current.error?.kind).toBe("invalid_id");
    expect(toastError).toHaveBeenCalledTimes(1);

    // Re-render with the same invalid id — no duplicate toast.
    rerender({ id: "draft-abc" });
    await act(async () => { await Promise.resolve(); });
    expect(toastError).toHaveBeenCalledTimes(1);
  });

  it("retries when sessionId becomes a valid UUID", async () => {
    const { result, rerender } = renderHook(
      ({ id }: { id: string }) => useSessionParticipation({ sessionId: id }),
      { initialProps: { id: "not-a-uuid" } },
    );
    await act(async () => { await Promise.resolve(); });
    expect(fromMock).not.toHaveBeenCalled();

    rerender({ id: VALID });
    await act(async () => { await Promise.resolve(); });
    expect(fromMock).toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });
});
