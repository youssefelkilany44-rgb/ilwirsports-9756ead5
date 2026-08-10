import type { Session } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { waitForOAuthSession } from "@/lib/oauth-callback-session";

function session(id: string): Session {
  return { user: { id } } as Session;
}

function authHarness(initial: Session | null) {
  let listener: ((event: string, value: Session | null) => void) | undefined;
  const unsubscribe = vi.fn();
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: initial }, error: null }),
      onAuthStateChange: vi.fn((callback) => {
        listener = callback;
        return { data: { subscription: { id: "test", callback, unsubscribe } } };
      }),
    },
    emit(value: Session | null) {
      listener?.("SIGNED_IN", value);
    },
    unsubscribe,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("OAuth callback session wait", () => {
  it("returns an already-restored session immediately", async () => {
    const harness = authHarness(session("ready"));
    await expect(waitForOAuthSession(harness.auth as never, 100)).resolves.toMatchObject({
      user: { id: "ready" },
    });
    expect(harness.unsubscribe).toHaveBeenCalledOnce();
  });

  it("waits for a delayed signed-in event instead of bouncing to login", async () => {
    vi.useFakeTimers();
    const harness = authHarness(null);
    const pending = waitForOAuthSession(harness.auth as never, 8_000);
    harness.emit(session("delayed"));
    await expect(pending).resolves.toMatchObject({ user: { id: "delayed" } });
  });

  it("returns null after the bounded callback timeout", async () => {
    vi.useFakeTimers();
    const harness = authHarness(null);
    const pending = waitForOAuthSession(harness.auth as never, 8_000);
    await vi.advanceTimersByTimeAsync(8_000);
    await expect(pending).resolves.toBeNull();
    expect(harness.unsubscribe).toHaveBeenCalledOnce();
  });
});
