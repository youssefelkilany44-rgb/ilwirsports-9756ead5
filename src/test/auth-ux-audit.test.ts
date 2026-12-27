// Auth UX audit (27 Dec 2026): the Profile tab is reachable signed out with a
// clear sign-in prompt, /login always has a way back, and sign-out clears the
// session and replaces history so Back cannot bounce into the guard again.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(path, "utf8");

describe("auth UX: profile tab, sign in and sign out discoverability", () => {
  it("profile signed-out state offers a primary sign-in CTA that returns to /profile", () => {
    const profile = source("src/routes/_tabs.profile.tsx");
    expect(profile).toContain('data-testid="profile-signed-out"');
    expect(profile).toContain('search={{ redirect: "/profile" } as never}');
    expect(profile).toContain("signOutClient()");
    expect(profile).toContain('data-testid="profile-quick-signout"');
  });

  it("login page has a back-to-home link and names the redirect it will return to", () => {
    const login = source("src/routes/login.tsx");
    expect(login).toContain('data-testid="login-back-home"');
    expect(login).toContain('data-testid="login-redirect-context"');
  });

  it("top bar shows a Sign in entry point to signed-out visitors", () => {
    const topbar = source("src/components/layout/TopBar.tsx");
    expect(topbar).toContain('data-testid="topbar-sign-in"');
    expect(topbar).toContain("authConfirmed && !user");
  });

  it("sign-out clears the session locally and replaces history", () => {
    const helper = source("src/lib/auth-signout.ts");
    expect(helper).toContain('scope: "local"');
    expect(helper).toContain("ilwir.auth.snapshot.v1");
    expect(source("src/routes/settings.tsx")).toContain('navigate({ to: "/login", replace: true })');
    expect(source("src/routes/_tabs.profile.tsx")).toContain('navigate({ to: "/login", replace: true })');
  });

  it("tabs guard builds an internal redirect target, not a full href", () => {
    const layout = source("src/routes/_tabs.tsx");
    expect(layout).toContain("buildInternalTarget(");
    expect(layout).toContain("href: internalHref");
  });
});
