/**
 * Guards the env-compat + key-validation contract that fixes the
 * "GitHub dispatch failed (404)" regressions:
 *
 *  - `resolveRepo` accepts BOTH the canonical `GITHUB_REPOSITORY` and the
 *    legacy `GITHUB_REPO` env var (whichever exists), so production keeps
 *    working without renaming the workspace secret.
 *  - `validateDispatchKey` rejects empty or <16-char keys so callers can
 *    fail gracefully with a clear setup message instead of a silent 401.
 *  - `withRetry` retries on 429/5xx with a 500ms → 1s → 2s → 4s schedule,
 *    capped at 4 attempts, and STOPS on 2xx/4xx — never thrashes GitHub.
 */
import { describe, it, expect } from "vitest";
import {
  resolveRepo,
  validateDispatchKey,
  isTransient,
  backoffMs,
  withRetry,
} from "@/lib/seo-dispatch";

describe("resolveRepo", () => {
  it("prefers GITHUB_REPOSITORY", () => {
    expect(resolveRepo({ GITHUB_REPOSITORY: "a/b", GITHUB_REPO: "x/y" } as any)).toBe("a/b");
  });
  it("falls back to GITHUB_REPO", () => {
    expect(resolveRepo({ GITHUB_REPO: "owner/name" } as any)).toBe("owner/name");
  });
  it("returns null for malformed values", () => {
    expect(resolveRepo({ GITHUB_REPOSITORY: "" } as any)).toBeNull();
    expect(resolveRepo({ GITHUB_REPOSITORY: "no-slash" } as any)).toBeNull();
    expect(resolveRepo({ GITHUB_REPOSITORY: "a/b/c" } as any)).toBeNull();
    expect(resolveRepo({} as any)).toBeNull();
  });
});

describe("validateDispatchKey", () => {
  it("rejects empty / undefined", () => {
    expect(validateDispatchKey(undefined).ok).toBe(false);
    expect(validateDispatchKey("").ok).toBe(false);
  });
  it("rejects short keys (<16 chars)", () => {
    expect(validateDispatchKey("short-key").ok).toBe(false);
  });
  it("accepts a 16+ char key", () => {
    expect(validateDispatchKey("ilwir-seo-dispatch-2026-emerald-gold").ok).toBe(true);
  });
});

describe("retry / backoff", () => {
  it("classifies transient vs terminal statuses", () => {
    expect(isTransient(429)).toBe(true);
    expect(isTransient(500)).toBe(true);
    expect(isTransient(503)).toBe(true);
    expect(isTransient(204)).toBe(false);
    expect(isTransient(401)).toBe(false);
    expect(isTransient(404)).toBe(false);
  });
  it("backoff schedule is 500ms → 1s → 2s → 4s", () => {
    expect([1, 2, 3, 4].map((a) => backoffMs(a))).toEqual([500, 1000, 2000, 4000]);
  });
  it("withRetry stops on first non-transient response", async () => {
    let calls = 0;
    const { attempt } = await withRetry(
      async () => {
        calls++;
        return { res: { status: 204, headers: new Headers() } as Response };
      },
      { sleep: async () => {} },
    );
    expect(calls).toBe(1);
    expect(attempt).toBe(1);
  });
  it("withRetry retries 4x on persistent 503 then returns the last response", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const { attempt, res } = await withRetry(
      async () => {
        calls++;
        return { res: { status: 503, headers: new Headers() } as Response };
      },
      {
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      },
    );
    expect(calls).toBe(4);
    expect(attempt).toBe(4);
    expect(res.status).toBe(503);
    expect(sleeps).toEqual([500, 1000, 2000]); // 3 sleeps between 4 attempts
  });
  it("withRetry recovers when a retry succeeds", async () => {
    const sequence = [503, 429, 204];
    const { attempt, res } = await withRetry(
      async () => ({ res: { status: sequence.shift()!, headers: new Headers() } as Response }),
      { sleep: async () => {} },
    );
    expect(attempt).toBe(3);
    expect(res.status).toBe(204);
  });
});
