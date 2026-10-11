/**
 * 2026-10-12, live: a signed-in host opening /sessions/<id>/host directly (a
 * refresh, a push-notification deep link, a shared link) landed on "Sign in".
 * The route's beforeLoad ran on the SERVER, where the Supabase session (kept
 * in localStorage) does not exist: requireAuthClient() returned early and
 * getClientUserId() was null, so it redirected to /login.
 *
 * The project's own rule (src/routes/_authenticated/route.tsx): a route gated
 * on the browser session must be client-rendered (`ssr: false`). This guard
 * scans every route so a new one cannot reintroduce the bug.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? routeFiles(p) : /\.tsx?$/.test(name) ? [p] : [];
  });
}

/** beforeLoad that redirects on the browser-only session read. */
function gatesOnClientSession(src: string): boolean {
  const i = src.indexOf("beforeLoad");
  if (i < 0) return false;
  const body = src.slice(i, i + 1500);
  return (
    /getClientUserId\(\)|authBoot\.getState\(\)/.test(body) &&
    /throw redirect\(\{\s*to:\s*"\/login"/.test(body) &&
    // A route that skips the check on the server (and re-checks on the client) is safe.
    !/typeof window === "undefined"\)\s*return/.test(body)
  );
}

describe("routes gated on the browser session are client-rendered", () => {
  const offenders = routeFiles("src/routes")
    .filter((f) => gatesOnClientSession(readFileSync(f, "utf8")))
    .filter((f) => !/\bssr:\s*false\b/.test(readFileSync(f, "utf8")));

  it("every such route declares ssr: false", () => {
    expect(offenders.map((f) => f.replace(/\\/g, "/"))).toEqual([]);
  });

  it("NEGATIVE CONTROL: the detector finds the pattern", () => {
    const sample = `beforeLoad: async () => { await requireAuthClient(); const uid = getClientUserId(); if (!uid) throw redirect({ to: "/login" }); }`;
    expect(gatesOnClientSession(sample)).toBe(true);
    expect(gatesOnClientSession(`beforeLoad: () => {}`)).toBe(false);
  });
});
