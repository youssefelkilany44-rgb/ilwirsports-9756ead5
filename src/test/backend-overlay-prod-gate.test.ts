import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shouldEnableDiagnostics } from "@/components/BackendErrorsOverlay";

/**
 * RT-01 — production backend-internals gate.
 *
 * The overlay renders table names, RLS/grant rules, PostgREST codes/hints
 * and raw messages. It must be activatable in DEV builds only: no query
 * string, localStorage flag, or caller-supplied value may switch it on in
 * a production build, for anonymous visitors or anyone else.
 */
describe("RT-01 · backend diagnostics are DEV-only", () => {
  it("enables in DEV, disables in production", () => {
    expect(shouldEnableDiagnostics({ isDev: true })).toBe(true);
    expect(shouldEnableDiagnostics({ isDev: false })).toBe(false);
  });

  it("has no client-controlled activation path in source (negative control)", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/BackendErrorsOverlay.tsx"),
      "utf8",
    );
    // No client-controlled ACTIVATION reads: localStorage reads, query-string
    // reads, or debug-flag checks. (The doc comment names the banned
    // mechanisms; these assertions target code, not prose.)
    expect(src).not.toMatch(/localStorage\s*\.\s*(getItem|setItem|\[)/);
    expect(src).not.toMatch(/location\.search/);
    expect(src).not.toMatch(/new\s+URLSearchParams/);
    expect(src).not.toMatch(/\.get\(\s*["']debug["']\s*\)/);
    // The only environment read is the build-time DEV flag.
    expect(src).toMatch(/import\.meta\.env\?\.DEV/);
  });

  it("never wraps fetch when disabled (component self-gates before wrapping)", () => {
    const src = readFileSync(
      join(process.cwd(), "src/components/BackendErrorsOverlay.tsx"),
      "utf8",
    );
    // The effect bails before touching window.fetch …
    expect(src).toMatch(/if \(!isEnabled\(\)[^)]*\) return;/);
    // … and renders nothing when disabled or when there is nothing to show.
    expect(src).toMatch(/if \(!isEnabled\(\) \|\| items\.length === 0\) return null;/);
  });
});
