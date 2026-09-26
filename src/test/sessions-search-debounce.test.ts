/**
 * Regression: the Sessions search input must not fire a server query on every
 * keystroke. Typing into the search box should be responsive locally, but the
 * network request must only fire after the user pauses typing.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const route = readFileSync(resolve(__dirname, "../routes/_tabs.sessions.tsx"), "utf8");

describe("Sessions search debounce", () => {
  it("imports useDebounce", () => {
    expect(route).toContain('import { useDebounce } from "@/hooks/use-debounce"');
  });

  it("declares a debouncedQuery from the raw query state", () => {
    expect(route).toMatch(/const debouncedQuery = useDebounce\(query, 300\)/);
  });

  it("uses debouncedQuery in the actor-scoped nearby-sessions query key", () => {
    // The useInfiniteQuery queryKey must reference debouncedQuery, not raw query
    // The key object carries query: debouncedQuery among other filters; don't
    // over-anchor the array close (a trailing comma / extra keys are fine).
    expect(route).toMatch(
      /queryKey:\s*\[\s*"nearby-sessions",\s*viewerId,\s*\{[^}]*query:\s*debouncedQuery[^}]*}/,
    );
  });

  it("uses debouncedQuery in the prefetch key and query body", () => {
    expect(route).toMatch(/query:\s*debouncedQuery,\s*radiusKm/);
    expect(route).toMatch(/query:\s*debouncedQuery\s*\|\|\s*null/);
  });
});
