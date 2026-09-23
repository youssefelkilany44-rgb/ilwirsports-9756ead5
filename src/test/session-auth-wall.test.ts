import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { shouldShowAuthWall } from "@/lib/session-detail-state";

/**
 * Defect E — AUTH_LOADING != ANONYMOUS.
 *
 * The session route walled on `!authLoading && !authUser`, but `loading`
 * goes false on the boot (900ms) and useAuth (1200ms) WATCHDOG timeouts —
 * "gave up waiting" was rendered as "anonymous". A signed-in player on a
 * slow restore saw "Sign in to open this session" for a session that was
 * still resolving. The wall now requires an EXPLICIT anonymous answer
 * (`authConfirmed`: getSession resolved or an auth event arrived, and still
 * no user).
 */

describe("shouldShowAuthWall — the wall needs an explicit anonymous", () => {
  it("slow auth (unconfirmed, no user yet) never walls", () => {
    expect(shouldShowAuthWall({ authConfirmed: false, authUser: null })).toBe(false);
  });

  it("slow auth with a user never walls", () => {
    expect(
      shouldShowAuthWall({ authConfirmed: false, authUser: { id: "u1" } }),
    ).toBe(false);
  });

  it("expired session (confirmed null user) walls — sign-in restores it", () => {
    expect(shouldShowAuthWall({ authConfirmed: true, authUser: null })).toBe(true);
  });

  it("real anonymous (confirmed null user) walls", () => {
    expect(
      shouldShowAuthWall({ authConfirmed: true, authUser: undefined }),
    ).toBe(true);
  });

  it("signed-in never walls, confirmed or not", () => {
    expect(shouldShowAuthWall({ authConfirmed: true, authUser: { id: "u1" } })).toBe(
      false,
    );
    expect(shouldShowAuthWall({ authConfirmed: false, authUser: { id: "u1" } })).toBe(
      false,
    );
  });

  it("deep link / refresh / return-from-login decide on the same two inputs", () => {
    // No third input (no timers, no route state) may feed the predicate.
    expect(shouldShowAuthWall.length).toBe(1);
    const src = shouldShowAuthWall.toString();
    expect(src).toContain("authConfirmed");
    expect(src).toContain("authUser");
  });
});

describe("authBoot — timeout is unknown, never anonymous", () => {
  let listeners: Array<(event: string, session: unknown) => void>;
  let getSessionImpl: () => Promise<unknown>;

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    listeners = [];
    getSessionImpl = () => new Promise(() => {});
    vi.doMock("@/integrations/supabase/client", () => ({
      supabase: {
        auth: {
          getSession: vi.fn(() => getSessionImpl()),
          onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
            listeners.push(cb);
            return { data: { subscription: { unsubscribe: () => {} } } };
          }),
          signOut: vi.fn(),
        },
      },
    }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("@/integrations/supabase/client");
  });

  it("a hung restore past the boot timeout is ready-but-UNCONFIRMED", async () => {
    const { authBoot } = await import("@/lib/auth-boot");
    const p = authBoot.ready();
    // Flush the 900ms boot timeout (advance first — ready() only resolves
    // when the timeout fires).
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    const s = authBoot.getState();
    expect(s.ready).toBe(true);
    expect(s.user).toBeNull();
    // The defect: this state used to read as anonymous. It is unknown.
    expect(s.authConfirmed).toBe(false);
    expect(shouldShowAuthWall({ authConfirmed: s.authConfirmed, authUser: s.user })).toBe(
      false,
    );
  });

  it("a late session event confirms and the wall predicate follows", async () => {
    const { authBoot } = await import("@/lib/auth-boot");
    const p = authBoot.ready();
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(authBoot.getState().authConfirmed).toBe(false);
    const user = { id: "late-user" };
    for (const cb of listeners) cb("INITIAL_SESSION", { user });
    const s = authBoot.getState();
    expect(s.authConfirmed).toBe(true);
    expect(s.user).toEqual(user);
    expect(shouldShowAuthWall({ authConfirmed: s.authConfirmed, authUser: s.user })).toBe(
      false,
    );
  });

  it("a fast null answer confirms genuine anonymity (wall allowed)", async () => {
    getSessionImpl = () => Promise.resolve({ data: { session: null } });
    const { authBoot } = await import("@/lib/auth-boot");
    await authBoot.ready();
    await vi.advanceTimersByTimeAsync(0);
    const s = authBoot.getState();
    expect(s.authConfirmed).toBe(true);
    expect(s.user).toBeNull();
    expect(shouldShowAuthWall({ authConfirmed: s.authConfirmed, authUser: s.user })).toBe(
      true,
    );
  });
});
