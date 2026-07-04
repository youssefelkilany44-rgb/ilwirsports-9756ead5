/**
 * CI parity guard for session lock/cancel messaging.
 *
 * Server handlers that gate communication mutations on `joins_locked` or
 * `status === 'cancelled'` MUST throw the canonical `LOCK_REASONS` strings
 * from `@/lib/session-lock-copy`. If a handler paraphrases the message,
 * `mapServerLockError` still catches it heuristically, but UI/server
 * byte-parity breaks and the shared error mapping degrades.
 *
 * This test walks every server-function/route module, finds every `throw`
 * that lives in a lock-related branch, and asserts the throw expression
 * references `LOCK_REASONS`. Ignored files: the copy module itself and
 * pure test/fixture code.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join } from "node:path";
import {
  LOCK_REASONS,
  ALL_LOCK_REASON_STRINGS,
  mapServerLockError,
} from "@/lib/session-lock-copy";

const ROOT = resolve(__dirname, "../..");
const LIB = join(ROOT, "src/lib");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const s = statSync(p);
    if (s.isDirectory()) out.push(...walk(p));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(p);
  }
  return out;
}

const SERVER_FILES = walk(LIB).filter(
  (f) =>
    /\.(functions|server)\.ts$/.test(f) &&
    !f.endsWith("session-lock-copy.ts"),
);

describe("lock/cancel server throws — LOCK_REASONS parity", () => {
  it("every server file that reads joins_locked imports LOCK_REASONS", () => {
    const offenders: string[] = [];
    for (const file of SERVER_FILES) {
      const src = readFileSync(file, "utf8");
      if (!/joins_locked/.test(src)) continue;
      // Only care about files that actually throw when locked/cancelled.
      if (!/throw\s+new\s+Error\s*\(/.test(src)) continue;
      if (!/LOCK_REASONS/.test(src)) {
        offenders.push(file.replace(ROOT + "/", ""));
      }
    }
    expect(
      offenders,
      `These server files gate on joins_locked but don't import LOCK_REASONS — ` +
        `use LOCK_REASONS.locked.<mutation> / LOCK_REASONS.cancelled.<mutation> ` +
        `so UI/server parity holds.\n  ${offenders.join("\n  ")}`,
    ).toEqual([]);
  });

  it("no server file hard-codes a lock/cancel copy string outside session-lock-copy", () => {
    const forbidden = [
      "Session is locked",
      "Session is cancelled",
    ];
    const offenders: Array<{ file: string; line: number; text: string }> = [];
    for (const file of SERVER_FILES) {
      const src = readFileSync(file, "utf8");
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        // Skip comments so doc references don't trip the guard.
        const code = line.replace(/\/\/.*$/, "").replace(/\/\*[\s\S]*?\*\//g, "");
        for (const phrase of forbidden) {
          if (code.includes(`"${phrase}`) || code.includes(`'${phrase}`)) {
            offenders.push({
              file: file.replace(ROOT + "/", ""),
              line: i + 1,
              text: line.trim(),
            });
          }
        }
      });
    }
    expect(
      offenders,
      `Hard-coded lock/cancel copy found — use LOCK_REASONS instead:\n` +
        offenders.map((o) => `  ${o.file}:${o.line}  ${o.text}`).join("\n"),
    ).toEqual([]);
  });
});

describe("mapServerLockError — shared error → UI reason mapping", () => {
  it("returns the exact canonical string for every LOCK_REASONS throw", () => {
    for (const msg of ALL_LOCK_REASON_STRINGS) {
      expect(mapServerLockError(new Error(msg))).toBe(msg);
    }
  });

  it("falls back to the per-mutation locked reason for legacy 'session locked' errors", () => {
    expect(
      mapServerLockError(new Error("The session is locked."), "createInvite"),
    ).toBe(LOCK_REASONS.locked.createInvite);
  });

  it("falls back to the per-mutation cancelled reason for legacy 'cancelled' errors", () => {
    expect(
      mapServerLockError(new Error("Session was cancelled by host"), "shareInvite"),
    ).toBe(LOCK_REASONS.cancelled.shareInvite);
  });

  it("returns null for unrelated errors", () => {
    expect(mapServerLockError(new Error("network down"))).toBeNull();
    expect(mapServerLockError(null)).toBeNull();
    expect(mapServerLockError(undefined)).toBeNull();
  });
});
