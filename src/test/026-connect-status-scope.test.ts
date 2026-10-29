/**
 * 026 T046 — connect status scoped to the actor (MSG-FR-11 / PIP 2.3).
 *
 * The assistant status query was keyed `["mcp","assistant-status"]` with no
 * user id, and nothing cleared the React Query cache on SIGNED_OUT. In one
 * tab that means: sign out as A, sign in as B, and B can be painted with A's
 * connection badge until the refetch lands. The content was never A's (the
 * server scopes the read), but the badge was still wrong.
 *
 * Two independent fixes, both tested here:
 *   1. the key carries the actor;
 *   2. sign-out empties the cache, so any *other* user-scoped key that forgets
 *      the actor cannot serve the previous account either.
 *
 * The negative control is the first test: with the old key, the two accounts
 * collide. That is the leak, reproduced.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync, readdirSync, statSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { QueryClient } from "@tanstack/react-query";
import {
  registerQueryClient,
  resetQueryCacheForSignOut,
} from "@/lib/query-client-registry";

function freshClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: Infinity } },
  });
}

const STATUS_A = { connected: true, label: "Connected", account: "a" };
const STATUS_B = { connected: false, label: "Not connected", account: "b" };

beforeEach(() => {
  registerQueryClient(null);
});

describe("026 T046 — the old key collides (this is the leak)", () => {
  it("NEGATIVE CONTROL: an unscoped key serves account A's status to account B", () => {
    const qc = freshClient();
    qc.setQueryData(["mcp", "assistant-status"], STATUS_A);
    // B signs in; nothing invalidates the unscoped entry.
    const servedToB = qc.getQueryData(["mcp", "assistant-status"]);
    expect(servedToB).toEqual(STATUS_A);
    expect(servedToB).not.toEqual(STATUS_B);
  });
});

describe("026 T046 — an actor-scoped key cannot collide", () => {
  it("keeps two accounts in separate entries", () => {
    const qc = freshClient();
    qc.setQueryData(["mcp", "assistant-status", "user-a"], STATUS_A);
    qc.setQueryData(["mcp", "assistant-status", "user-b"], STATUS_B);
    expect(qc.getQueryData(["mcp", "assistant-status", "user-a"])).toEqual(STATUS_A);
    expect(qc.getQueryData(["mcp", "assistant-status", "user-b"])).toEqual(STATUS_B);
  });

  it("a cold key for B is undefined, not A's payload", () => {
    const qc = freshClient();
    qc.setQueryData(["mcp", "assistant-status", "user-a"], STATUS_A);
    expect(qc.getQueryData(["mcp", "assistant-status", "user-b"])).toBeUndefined();
  });
});

describe("026 T046 — sign-out empties the cache", () => {
  it("clears every entry, scoped or not", () => {
    const qc = freshClient();
    registerQueryClient(qc);
    qc.setQueryData(["mcp", "assistant-status", "user-a"], STATUS_A);
    qc.setQueryData(["mcp", "assistant-status"], STATUS_A);
    qc.setQueryData(["profile", "user-a"], { name: "A" });
    qc.setQueryData(["sessions", "public"], [{ id: 1 }]);
    expect(qc.getQueryCache().getAll().length).toBeGreaterThan(0);

    resetQueryCacheForSignOut();

    expect(qc.getQueryCache().getAll()).toHaveLength(0);
  });

  it("is safe before a client is registered and after it is removed", () => {
    expect(() => resetQueryCacheForSignOut()).not.toThrow();
    registerQueryClient(freshClient());
    registerQueryClient(null);
    expect(() => resetQueryCacheForSignOut()).not.toThrow();
  });

  it("NEGATIVE CONTROL: without the reset the cache survives sign-out", () => {
    const qc = freshClient();
    qc.setQueryData(["mcp", "assistant-status", "user-a"], STATUS_A);
    // Deliberately no reset — the assertion below is what would be served.
    expect(qc.getQueryData(["mcp", "assistant-status", "user-a"])).toEqual(STATUS_A);
  });
});

describe("026 T046 — no assistant-status query in src keys without the actor", () => {
  const ROOT = process.cwd();

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p, out);
      else if (/\.(ts|tsx)$/.test(name)) out.push(p);
    }
    return out;
  }

  /** Returns the offending `file:line` for every unscoped status key. */
  function findUnscopedStatusKeys(files: string[]): string[] {
    const bad: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        // Only real queryKey literals, not prose or type unions.
        if (!/queryKey\s*:\s*\[/.test(line)) return;
        if (!/["']assistant-status["']/.test(line)) return;
        // A scoped key names something after the literal.
        const after = line.split(/["']assistant-status["']/)[1] ?? "";
        const scoped = /^\s*,\s*[A-Za-z_$][\w$.]*/.test(after);
        if (!scoped) bad.push(`${file}:${i + 1}`);
      });
    }
    return bad;
  }

  it("every assistant-status queryKey is actor-scoped", () => {
    // Split on both separators: this repo is developed on Windows and built
    // on Linux, and a `/test/` filter silently scans the tests on Windows —
    // where the planted negative-control literal lives.
    const files = walk(join(ROOT, "src")).filter(
      (f) => !f.split(/[\\/]/).includes("test"),
    );
    expect(files.length).toBeGreaterThan(100);
    expect(findUnscopedStatusKeys(files)).toEqual([]);
  });

  it("NEGATIVE CONTROL: the scanner flags the old literal", () => {
    const planted = join(ROOT, "src", "__scan_control__.ts");
    writeFileSync(planted, `const q = { queryKey: ["mcp", "assistant-status"] };\n`);
    try {
      expect(findUnscopedStatusKeys([planted])).toEqual([`${planted}:1`]);
    } finally {
      rmSync(planted, { force: true });
    }
  });
});
