/**
 * 022 / lane SE / T023 — the "Account changed while loading sessions" race (PD D5-F3).
 *
 * The guard `readForSessionActor` refuses to hand a response to an actor whose
 * identity changed while the read was in flight. That refusal is correct — it
 * stops account A's roster landing in account B's cache. What was wrong is that
 * the sessions routes surfaced the refusal to the player.
 *
 * `authBoot` notifies its listeners synchronously, and React re-renders with the
 * new `viewerId` on a later pass. So for one render the component still observes
 * the OLD query key, whose fetch has just rejected with "Account changed while
 * loading sessions" — the player sees a server error with a Retry button, and it
 * clears itself a moment later. That is the "transient" in D5-F3.
 *
 * The query keys already carry the actor id (pinned by
 * `session-query-actor.test.ts`), so the remaining half of the task is: an
 * aborted fetch is ignored, not reported.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const state = vi.hoisted(() => ({ actor: "a" as string | null, listeners: new Set<() => void>() }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => state.actor }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    subscribe: (listener: () => void) => {
      state.listeners.add(listener);
      return () => state.listeners.delete(listener);
    },
  },
}));

import { isActorChangedError, readForSessionActor } from "@/lib/session-query-actor";

beforeEach(() => {
  state.actor = "a";
  state.listeners.clear();
});

describe("T023 the actor-changed refusal is a discardable race, not a fault", () => {
  it("throws a typed error when identity changes mid-flight", async () => {
    let finish!: (value: string[]) => void;
    const result = readForSessionActor("a", () => new Promise<string[]>((resolve) => {
      finish = resolve;
    }));
    state.actor = null;
    finish(["private-session"]);
    await expect(result).rejects.toThrow(/Account changed/);
  });

  it("recognises that error by class and nothing else", async () => {
    let finish!: (value: string[]) => void;
    const result = readForSessionActor("a", () => new Promise<string[]>((resolve) => {
      finish = resolve;
    }));
    state.actor = "b";
    finish(["private-session"]);
    const err = await result.catch((e: unknown) => e);

    expect(isActorChangedError(err)).toBe(true);
    // A look-alike plain Error must NOT be treated as the race, or a real
    // server failure would be silently swallowed as "the account changed".
    expect(isActorChangedError(new Error("Account changed while loading sessions"))).toBe(false);
    expect(isActorChangedError(new Error("permission denied for table session_participants"))).toBe(false);
    expect(isActorChangedError(new TypeError("Failed to fetch"))).toBe(false);
    expect(isActorChangedError(null)).toBe(false);
    expect(isActorChangedError("Account changed while loading sessions")).toBe(false);
  });

  it("still refuses a read that starts with mismatched identity", async () => {
    const fetch = vi.fn();
    await expect(readForSessionActor("b", fetch)).rejects.toThrow(/Account changed/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still returns a response to the actor that asked for it", async () => {
    await expect(readForSessionActor("a", async () => ["owned-session"])).resolves.toEqual([
      "owned-session",
    ]);
  });
});

describe("T023 every sessions route discards the race instead of reporting it", () => {
  // All three are lane-SE routes (`src/routes/sessions*`). Leaving any one of
  // them reporting the race would move the error rather than remove it.
  const ROUTES = [
    "src/routes/_tabs.sessions.tsx",
    "src/routes/sessions.map.tsx",
    "src/routes/sessions.$sessionId.tsx",
  ] as const;

  it.each(ROUTES)("%s guards the readForSessionActor call with isActorChangedError", (route) => {
    const src = readFileSync(route, "utf8");
    expect(src, `${route} must import the predicate`).toContain("isActorChangedError");
    expect(src, `${route} must use the guard`).toMatch(/isActorChangedError\(/);

    // The guard has to sit in a catch that RETURNS, not one that rethrows: a
    // `catch { if (isActorChangedError(e)) throw e }` would change nothing.
    // Other errors must still rethrow — swallowing a real failure would be
    // worse than the bug — so the check is that THIS branch returns (with or
    // without braces: `if (...) return x` or `if (...) { return x }`).
    const guards = [...src.matchAll(/isActorChangedError\(([^)]*)\)\s*\)?\s*\{?\s*return/g)];
    expect(
      guards.length,
      `${route}: the isActorChangedError branch must return, not rethrow`,
    ).toBeGreaterThan(0);
  });

  it("every route still rethrows a real failure after the race guard", () => {
    // The guard must not become a blanket swallow: a permission error or a
    // network failure has to reach the error surface.
    for (const route of ROUTES) {
      const src = readFileSync(route, "utf8");
      expect(src, `${route} must still rethrow non-race errors`).toMatch(/throw err;/);
    }
  });

  it("no sessions route renders the race message to the player", () => {
    for (const route of ROUTES) {
      const src = readFileSync(route, "utf8");
      // The literal may appear in a comment explaining the fix, but never as a
      // string the player can read.
      const rendered = src
        .split("\n")
        .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
        .join("\n");
      expect(rendered, `${route} still surfaces the race text`).not.toContain(
        "Account changed while loading sessions",
      );
    }
  });

  it("the /sessions list keeps the actor in every query key", () => {
    const src = readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
    expect(src).toMatch(/"nearby-sessions",\s*viewerId,/);
    expect(src).toMatch(/"my-sessions-grouped",\s*viewerId/);
    expect(src).toMatch(/"my-joined-session-ids",\s*meId \?\? null/);
  });
});
