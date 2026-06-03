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

  it("accepts typed search for other validateSearch routes", () => {
    const links = [
      { to: "/sessions/map" } as const,
      { to: "/sessions/mine", search: { highlight: undefined, tab: undefined } } as const,
      { to: "/login", search: { redirect: "/sessions" } } as const,
      { to: "/checkout/success" } as const,
      { to: "/markets" } as const,
      { to: "/gallery" } as const,
    ] satisfies ReadonlyArray<LinkProps>;
    expect(links.length).toBeGreaterThan(0);
  });

  it("accepts typed navigate for dynamic params", () => {
    const nav = {
      to: "/sessions/$sessionId",
      params: { sessionId: "abc" },
    } as const satisfies NavigateOptions;
    expect(nav.params.sessionId).toBe("abc");
  });

  it("route tree exposes critical route ids", () => {
    const src = readFileSync(
      resolve(__dirname, "..", "routeTree.gen.ts"),
      "utf8",
    );
    for (const id of [
      "/_tabs/sessions",
      "/_tabs/profile",
      "/sessions/$sessionId",
      "/sessions/map",
      "/sessions/mine",
      "/login",
    ]) {
      expect(src, `missing route id ${id}`).toContain(id);
    }
  });
});
