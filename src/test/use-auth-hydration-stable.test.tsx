/**
 * Phase D v5 (2026-10-12): React #418 (hydration text mismatch) on /sessions
 * for guests and on /chats, /compete, /leaderboards and more for signed-in
 * players. Root cause: `useAuth()` seeded its first client render from the
 * live `authBoot` state. The server always renders "auth not ready, nobody
 * signed in", but by the time the browser hydrates, authBoot has often
 * already resolved (and the optimistic snapshot is read from localStorage),
 * so the hydration render disagreed with the SSR HTML on every surface that
 * branches on auth. React then threw away the server HTML (#418).
 *
 * The hydration render must use the SERVER snapshot; the client state is
 * applied right after hydration.
 */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";

const boot = vi.hoisted(() => {
  const listeners = new Set<(s: unknown) => void>();
  const notReady = { ready: false, session: null, user: null, optimisticUser: null, authConfirmed: false, actorRevision: 0 };
  let state: any = notReady;
  return {
    listeners,
    notReady,
    set(next: any) { state = next; listeners.forEach((l) => l(state)); },
    authBoot: {
      ready: () => Promise.resolve(),
      getState: () => state,
      subscribe(fn: (s: unknown) => void) { listeners.add(fn); return () => listeners.delete(fn); },
      hasOptimisticUser: () => !!state.optimisticUser,
    },
  };
});

vi.mock("@/lib/auth-boot", () => ({
  authBoot: boot.authBoot,
  AUTH_BOOT_SERVER_STATE: boot.notReady,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signOut: vi.fn() } } }));
vi.mock("@/lib/nav-log", () => ({ navLog: vi.fn() }));

import { useAuth } from "@/lib/auth";

function Probe() {
  const { loading, user, isAuthenticated } = useAuth();
  return <p>{loading ? "loading" : user ? `user:${user.id}` : isAuthenticated ? "optimistic" : "guest"}</p>;
}

async function hydrateAfterAuthResolved(clientState: unknown) {
  // 1. Server render: auth is never ready on the server.
  boot.set(boot.notReady);
  const html = renderToString(<Probe />);
  // 2. Between SSR and hydration the browser resolves auth.
  boot.set(clientState);
  const el = document.createElement("div");
  el.innerHTML = html;
  document.body.appendChild(el);
  const recoverable: unknown[] = [];
  await act(async () => {
    hydrateRoot(el, <Probe />, { onRecoverableError: (e) => recoverable.push(e) });
  });
  return { html, recoverable, after: el.textContent };
}

describe("useAuth is hydration-stable (no React #418)", () => {
  it("a guest whose auth resolved before hydration: no mismatch, then shows guest", async () => {
    const r = await hydrateAfterAuthResolved({ ...boot.notReady, ready: true, authConfirmed: true });
    expect(r.html).toContain("loading");
    expect(r.recoverable).toEqual([]);
    expect(r.after).toBe("guest");
  });

  it("a signed-in player (optimistic snapshot + resolved user): no mismatch, then shows the user", async () => {
    const user = { id: "u-1" };
    const r = await hydrateAfterAuthResolved({ ...boot.notReady, ready: true, authConfirmed: true, user, optimisticUser: { id: "u-1" } });
    expect(r.recoverable).toEqual([]);
    expect(r.after).toBe("user:u-1");
  });

  it("after hydration, a later auth change still reaches the component", async () => {
    const r = await hydrateAfterAuthResolved({ ...boot.notReady, ready: true, authConfirmed: true });
    expect(r.after).toBe("guest");
    const el = document.body.lastElementChild!;
    await act(async () => boot.set({ ...boot.notReady, ready: true, authConfirmed: true, user: { id: "u-2" } }));
    expect(el.textContent).toBe("user:u-2");
  });
});

describe("AuthBootGate is hydration-stable too (/admin shell)", () => {
  it("auth resolved before hydration: no mismatch, then shows the children", async () => {
    const { AuthBootGate } = await import("@/components/auth/AuthBootGate");
    const Shell = () => (
      <AuthBootGate label="Admin">
        <p>admin-child</p>
      </AuthBootGate>
    );
    boot.set(boot.notReady);
    const html = renderToString(<Shell />);
    boot.set({ ...boot.notReady, ready: true, authConfirmed: true, user: { id: "a" } });
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.appendChild(el);
    const recoverable: unknown[] = [];
    await act(async () => {
      hydrateRoot(el, <Shell />, { onRecoverableError: (e) => recoverable.push(e) });
    });
    expect(recoverable).toEqual([]);
    expect(el.textContent).toContain("admin-child");
  });
});
