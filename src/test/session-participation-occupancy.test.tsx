import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: "owner" as string | null,
  rpc: vi.fn(),
  own: vi.fn(),
  channel: vi.fn(() => vi.fn()),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: mocks.user ? { id: mocks.user } : null }) }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => mocks.user }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: () => () => {} } }));
vi.mock("@/integrations/supabase/safe-channel", () => ({ createSafeChannel: mocks.channel }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: mocks.rpc,
  from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.own }) }) }) }),
} }));
import { useSessionParticipation } from "@/hooks/use-session-participation";

const session = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
beforeEach(() => {
  mocks.user = "owner";
  mocks.rpc.mockReset().mockResolvedValue({ data: [{ session_id: session, joined_count: 1 }], error: null });
  mocks.own.mockReset().mockResolvedValue({ data: { status: "joined" }, error: null });
  mocks.channel.mockClear();
});
afterEach(cleanup);

describe("session participation count identity", () => {
  it("loads guest count without a roster read or private subscription", async () => {
    mocks.user = null;
    const { result } = renderHook(() => useSessionParticipation({ sessionId: session, capacitySeed: 14, notifyOnError: false }));
    await flush();
    expect(result.current.joined).toBe(1);
    expect(result.current.myStatus).toBeNull();
    expect(mocks.own).not.toHaveBeenCalled();
    expect(mocks.channel).not.toHaveBeenCalled();
  });
  it("discards an old account's in-flight private count after switching actor/session", async () => {
    let resolveOld!: (value: unknown) => void;
    mocks.rpc.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    const { result, rerender } = renderHook(({ id }) => useSessionParticipation({ sessionId: id, capacitySeed: 14, notifyOnError: false }), { initialProps: { id: session } });
    mocks.user = "unrelated";
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    rerender({ id: other });
    await flush();
    expect(result.current.joined).toBeNull();
    expect(result.current.myStatus).toBeNull();
    await act(async () => { resolveOld({ data: [{ session_id: session, joined_count: 7 }], error: null }); });
    expect(result.current.joined).toBeNull();
    expect(result.current.isParticipating).toBe(false);
    expect(mocks.own).not.toHaveBeenCalled();
  });
  it("preserves a real zero but clears stale occupancy when a refresh fails", async () => {
    mocks.user = null;
    mocks.rpc.mockResolvedValue({ data: [{ session_id: session, joined_count: 0 }], error: null });
    const { result } = renderHook(() => useSessionParticipation({ sessionId: session, capacitySeed: 14, notifyOnError: false }));
    await flush();
    expect(result.current.joined).toBe(0);
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    await act(async () => { window.dispatchEvent(new Event("focus")); });
    expect(result.current.joined).toBeNull();
    expect(result.current.error?.kind).toBe("fetch_failed");
  });
});
