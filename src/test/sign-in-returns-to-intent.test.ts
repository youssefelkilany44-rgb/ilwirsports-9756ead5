import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Signing in must return you to what you were doing.
 *
 * Six surfaces rendered a bare `<Link to="/login">` with no redirect: league
 * season registration, tournament registration, the team page, the league
 * console, creating a league, and the session join. Two of those are the paid
 * entry journeys.
 *
 * A player taps Register on a tournament, is asked to sign in, signs in, and
 * arrives at the homepage — the tournament nowhere in sight, the moment of
 * intent gone. `/login` has always read a `redirect` param and always validated
 * it as a safe internal path. Only two callers in the whole app passed one.
 *
 * This is a property, not a list: any NEW sign-in gate on a journey route has
 * to carry the redirect too, or this fails.
 */

const ROUTES = "src/routes";

/** Routes where signing in is the destination, not an interruption. */
const AUTH_SURFACES = new Set([
  "login.tsx",
  "forgot-password.tsx",
  "reset-password.tsx",
  "auth.callback.tsx",
  "onboarding.tsx",
]);

/**
 * Routes where a sign-in link is incidental rather than mid-journey: a public
 * profile, the elite marketing page, the signed-out profile tab. Listed
 * explicitly so the exemption is a decision somebody made, not an accident.
 */
const INCIDENTAL = new Set(["u.$handle.tsx", "elite.tsx", "_tabs.profile.tsx"]);

/**
 * Routes where /login IS the intended destination because the visitor just
 * signed out — deliberately, everywhere, or by deleting their account.
 * Returning them to the screen they left would be wrong, not helpful. Listed so
 * the exemption is a decision rather than an oversight.
 */
const SIGN_OUT_DESTINATIONS = new Set([
  "settings.tsx",
  "settings.account.sessions.tsx",
  "settings.data.delete.tsx",
]);

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*/g, " ");
}

/** Every `<Link to="/login" ...>` element, whole, so its props can be read. */
function loginLinks(source: string): string[] {
  return [...source.matchAll(/<Link\b[^>]*?to="\/login"[\s\S]*?>/g)].map((m) => m[0]);
}

/** Every imperative `navigate({ to: "/login" ... })`, up to its closing brace. */
function loginNavigations(source: string): string[] {
  return [...source.matchAll(/navigate\(\{[^}]*?to:\s*"\/login"[^;]*?\)/g)].map((m) => m[0]);
}

const files = readdirSync(ROUTES).filter((f) => f.endsWith(".tsx"));

describe("no sign-in gate drops the visitor at Home", () => {
  it("finds sign-in gates to check — a passing scan of nothing proves nothing", () => {
    const gates = files.flatMap((f) => {
      const src = stripComments(readFileSync(join(ROUTES, f), "utf8"));
      return [...loginLinks(src), ...loginNavigations(src)];
    });
    expect(gates.length).toBeGreaterThan(5);
  });

  for (const file of files) {
    if (AUTH_SURFACES.has(file) || INCIDENTAL.has(file) || SIGN_OUT_DESTINATIONS.has(file)) continue;
    const source = stripComments(readFileSync(join(ROUTES, file), "utf8"));
    const gates = [...loginLinks(source), ...loginNavigations(source)];
    if (gates.length === 0) continue;

    it(`${file} carries the visitor back`, () => {
      for (const gate of gates) {
        // Both forms: JSX `search={...}` and `navigate({ search: { redirect } })`.
        expect(gate, `${file}: ${gate.slice(0, 140)}`).toMatch(
          /search\s*[=:]\s*\{[^]*?(signInSearch|useSignInSearch\(\)|redirect\s*:)/,
        );
      }
    });
  }
});

describe("the shared component", () => {
  const src = readFileSync("src/components/auth/SignInToContinue.tsx", "utf8");

  it("uses the CURRENT href, not a guessed path", () => {
    // A hardcoded destination returns the visitor to a screen somebody assumed
    // they were on. The href is the screen they were actually refused, search
    // string included — a registration that dropped its query would land
    // somewhere else.
    expect(src).toContain("useRouterState");
    expect(src).toContain("s.location.href");
  });

  it("does not sanitise the path itself", () => {
    // /login already validates `redirect` as a safe internal path in its
    // validateSearch. A second, different opinion about what is safe is how
    // the two drift apart.
    const login = readFileSync("src/routes/login.tsx", "utf8");
    expect(login).toContain("isSafeInternalPath");
    expect(src).not.toContain("isSafeInternalPath");
  });
});

describe("the paid journeys specifically", () => {
  // The two that cost money when they fail.
  for (const file of [
    "leagues.$leagueId.register.$seasonId.tsx",
    "tournaments.$tournamentId_.register.tsx",
  ]) {
    it(`${file} uses the returning gate`, () => {
      const src = readFileSync(join(ROUTES, file), "utf8");
      expect(src).toContain("SignInToContinue");
    });
  }

  it("the session join navigates back to the session", () => {
    const src = readFileSync(join(ROUTES, "sessions.$sessionId.tsx"), "utf8");
    // T084: the inline `/sessions/${sessionId}` literal moved into the pure
    // sessionSignInRedirect helper, which additionally preserves ?invite=.
    // The helper itself is unit-pinned in session-access-gate.test.ts; here we
    // pin that the route still wires its result into the login redirect.
    expect(src).toContain("sessionSignInRedirect({");
    expect(src).toMatch(/search:\s*\{\s*redirect:\s*signInRedirect\s*\}/);
  });
});
