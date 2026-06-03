/**
 * Compile-time + runtime smoke test for `/sessions` Link/navigate typing
 * and `/_tabs/profile` route resolution.
 *
 * If the route tree regresses (e.g. `validateSearch` changes shape, or
 * `_tabs/profile` is renamed/removed), this test will fail at typecheck
 * time AND at runtime when the route id can't be found.
 */
import { describe, it, expect } from "vitest";
import type { LinkProps, NavigateOptions } from "@tanstack/react-router";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SESSIONS_SEARCH = {
  highlight: undefined,
  tab: undefined,
  filter: undefined,
  sport: undefined,
  skill: undefined,
  gender: undefined,
  tag: undefined,
  fee: undefined,
  when: undefined,
  q: undefined,
  visibility: undefined,
} as const;

describe("route typing smoke", () => {
  it("accepts typed search params for <Link to='/sessions'>", () => {
    const linkProps = {
      to: "/sessions",
      search: SESSIONS_SEARCH,
    } as const satisfies LinkProps;
    expect(linkProps.to).toBe("/sessions");
  });

  it("accepts typed search params for navigate({ to: '/sessions' })", () => {
    const navOptions = {
      to: "/sessions",
      search: SESSIONS_SEARCH,
    } as const satisfies NavigateOptions;
    expect(navOptions.to).toBe("/sessions");
  });

  it("accepts to='/_tabs/profile' (canonical profile route id)", () => {
    const linkProps = { to: "/_tabs/profile" } as const satisfies LinkProps;
    expect(linkProps.to).toBe("/_tabs/profile");
  });

  it("route tree exposes /_tabs/sessions and /_tabs/profile", () => {
    const src = readFileSync(
      resolve(__dirname, "..", "routeTree.gen.ts"),
      "utf8",
    );
    expect(src).toContain("/_tabs/sessions");
    expect(src).toContain("/_tabs/profile");
  });
});
