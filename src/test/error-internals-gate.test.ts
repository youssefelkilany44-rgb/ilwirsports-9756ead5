import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * RT-03 — anonymous/expired-auth visitors must never see backend internals.
 *
 * Proven on production: anonymous 401s on /clubs + /notifications +
 * /tournaments rendered PostgREST/RLS/serverFn detail. Two gates pin it:
 *  1. FriendRequestsCard coerces the query result with a runtime
 *     Array.isArray contract (a truthy non-array/error shape used to crash
 *     on rows.length / rows.map).
 *  2. Every user-facing error fallback renders generic copy in production;
 *     raw messages are DEV-only. Operator signal stays server-side via
 *     reportClientError telemetry.
 */
const SRC = join(process.cwd(), "src");
const read = (p: string) => readFileSync(join(SRC, p), "utf8");

/** Every raw `{…message}` RENDER must sit behind a DEV gate. Telemetry
 *  payloads (reportClientError / reportWalkthroughEvent `message:` fields)
 *  are server-side operator signal, not user-visible renders, and are out
 *  of scope for this gate. */
function assertDevGated(src: string, file: string, needle: string) {
  let idx = src.indexOf(needle);
  expect(idx, `${file}: ${needle} missing entirely`).toBeGreaterThanOrEqual(0);
  while (idx >= 0) {
    const lineStart = src.lastIndexOf("\n", idx) + 1;
    const line = src.slice(lineStart, idx + needle.length);
    const isTelemetryField = /^\s*(message|extra|detail)\s*:/.test(line);
    if (!isTelemetryField) {
      const window = src.slice(Math.max(0, idx - 400), idx);
      expect(
        window.includes("import.meta.env?.DEV") || window.includes("showDetail"),
        `${file}: ungated raw render near offset ${idx}`,
      ).toBe(true);
    }
    idx = src.indexOf(needle, idx + needle.length);
  }
}

describe("RT-03 · no raw backend internals for visitors", () => {
  it("FriendRequestsCard coerces the request list with a runtime array contract", () => {
    const src = read("components/social/FriendRequestsCard.tsx");
    expect(src).toContain("Array.isArray(rowsRaw)");
    // No direct rows.length / rows.map on the uncoerced query value.
    expect(src).not.toMatch(/data: rows[^R]/);
  });

  it("TabErrorFallback shows raw detail in DEV only", () => {
    const src = read("components/TabErrorFallback.tsx");
    expect(src).toMatch(/showDetail/);
    expect(src).toMatch(/import\.meta\.env\?\.DEV/);
    assertDevGated(src, "TabErrorFallback.tsx", "{error.message}");
  });

  it("compete / country / dm / walkthrough fallbacks gate raw messages on DEV", () => {
    // Each file keeps exactly one user-visible raw render, and it sits
    // behind a DEV gate. Telemetry payloads and effect deps are
    // server-side/structural, not user-visible renders.
    const gated: Array<[string, string]> = [
      ["routes/compete.tsx", "{import.meta.env?.DEV && ("],
      ["routes/country.$code.tsx", "{import.meta.env?.DEV && ("],
      ["routes/dm.$userId.tsx", "{import.meta.env?.DEV ? ("],
      ["routes/deep.walkthrough.$id.tsx", "{import.meta.env?.DEV ? error.message"],
    ];
    for (const [f, gate] of gated) {
      expect(read(f), f).toContain(gate);
    }
    // Old ungated renders are gone.
    expect(read("routes/compete.tsx")).not.toContain("— {(error as Error).message}");
    expect(read("routes/country.$code.tsx")).not.toContain("Failed to load: {error.message}");
    expect(read("routes/dm.$userId.tsx")).not.toMatch(
      /Chat didn’t load safely\.<\/p>\s*<p className="text-sm text-mist">\{error\.message\}/,
    );
    expect(read("routes/deep.walkthrough.$id.tsx")).not.toContain(
      "{error.message || \"Something went wrong.\"}",
    );
  });

  it("RouteErrorFallback never renders the raw error to users", () => {
    const src = read("components/RouteErrorFallback.tsx");
    expect(src).not.toContain("{error.message}");
    expect(src).not.toContain("{e?.message}");
    // … but still reports (redacted) server-side for operators.
    expect(src).toContain("reportClientError");
  });
});
