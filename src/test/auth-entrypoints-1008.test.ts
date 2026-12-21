import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { detectInAppWebView } from "@/lib/external-open";
import { LOCALES, translate } from "@/lib/i18n";

/**
 * 2026-10-08 auth matrix fixes (F3a/F3b/F5/F8).
 *
 * All Google/Apple sign-in must go through the Lovable OAuth broker and land
 * on /auth/callback (the only page that installs broker tokens). Supabase-
 * native signInWithOAuth answers 400 "missing OAuth secret" in this project.
 */
const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("F3a: staff /admin/login is password + MFA only, no consumer OAuth", () => {
  const src = stripComments(read("src/routes/admin.login.tsx"));

  it("never starts an OAuth sign-in from the admin login", () => {
    expect(src).not.toMatch(/supabase\.auth\.signInWithOAuth/);
    expect(src).not.toMatch(/lovable\.auth\.signInWithOAuth/);
  });

  it("signs staff in with a password and refuses an aal1 consumer session", () => {
    expect(src).toMatch(/supabase\.auth\.signInWithPassword\(/);
    expect(src).toMatch(/aal2/);
  });
});

describe("F3a2: every member OAuth entry point returns through /auth/callback", () => {
  it.each([
    "src/routes/login.tsx",
    "src/routes/settings.account.connections.tsx",
    "src/components/auth/SessionExpiredSheet.tsx",
  ])("%s hands the auth wrapper an /auth/callback redirect_uri", (file) => {
    const src = stripComments(read(file));
    expect(src).toMatch(/lovable\.auth\.signInWithOAuth\(/);
    expect(src).toMatch(/\/auth\/callback/);
  });
});

describe("F3b: Connections → Connect Google returns through /auth/callback", () => {
  const src = stripComments(read("src/routes/settings.account.connections.tsx"));

  it("redirect_uri is /auth/callback?next=/settings/account/connections", () => {
    expect(src).toContain(
      '/auth/callback?next=${encodeURIComponent("/settings/account/connections")}',
    );
    expect(src).not.toMatch(/redirect_uri:\s*window\.location\.origin \+ "\/settings/);
  });

  it("explains honestly that Google links only via same-email sign-in", () => {
    expect(src).toContain('t("settings.connections.googleAutoLink")');
    expect(translate("en", "settings.connections.googleAutoLink")).toMatch(/same email/);
  });
});

describe("F5: in-app webview banner on /login", () => {
  const src = read("src/routes/login.tsx");

  it("detects in-app webviews client-side only (effect, not render)", () => {
    expect(src).toMatch(/const \[inAppWebView, setInAppWebView\] = useState\(false\)/);
    expect(src).toMatch(
      /useEffect\(\(\) => \{\s*setInAppWebView\(!safeIsCapacitor\(\) && detectInAppWebView\(\) !== null\);\s*\}, \[\]\)/,
    );
  });

  it("renders an accessible banner with an Open-in-browser action above the Google button", () => {
    const banner = src.indexOf('data-testid="inapp-google-banner"');
    const google = src.indexOf("onClick={signInGoogle}");
    const apple = src.indexOf("onClick={signInApple} className");
    expect(banner).toBeGreaterThan(-1);
    expect(banner).toBeLessThan(google);
    // Apple + email stay available (not wrapped by the in-app condition).
    expect(apple).toBeGreaterThan(google);
    const block = src.slice(
      src.indexOf("{inAppWebView && ("),
      src.indexOf("<button disabled={busy} onClick={signInGoogle}"),
    );
    expect(block).toContain('role="status"');
    expect(block).toContain('t("auth.inApp.googleBlocked")');
    expect(block).toContain('t("auth.inApp.openInBrowser")');
    expect(block).toMatch(/openExternal\(window\.location\.href/);
    expect(block).not.toMatch(/disabled=\{/);
  });

  it.each([
    ["instagram", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0"],
    ["facebook", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/440.0]"],
    ["tiktok", "Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120 Mobile Safari/537.36 musical_ly_2023"],
  ])("detector flags %s", (kind, ua) => {
    expect(detectInAppWebView(ua)).toBe(kind);
  });

  it("NEGATIVE CONTROL: real Safari / Chrome are not flagged", () => {
    expect(
      detectInAppWebView(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBeNull();
    expect(
      detectInAppWebView(
        "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
      ),
    ).toBeNull();
  });
});

describe("F8: signup with an immediate session never shows 'check your email'", () => {
  const src = read("src/routes/login.tsx");

  it("returns on data.session before setting verification=pending", () => {
    // D-057 (d27c94a91) added a legal-acceptance write inside the session
    // branch, so the guard is now a block. The guarantee is unchanged: the
    // branch RETURNS before "pending" (check your email) can be set.
    const guardRe = /if \(data\.session\) \{[^{}]*?(?:\{[^{}]*\}[^{}]*?)*return;\s*\}/;
    const m = guardRe.exec(src);
    const pending = src.indexOf('setVerification({ state: "pending"');
    expect(m).not.toBeNull();
    expect(pending).toBeGreaterThan(m!.index);
    // Negative control: the same regex must reject a session block with no return.
    expect(guardRe.test("if (data.session) {\n  void recordLegalAcceptance(a, { b: 1 });\n}")).toBe(false);
  });

  it("no longer promises a 6-digit code (template sends a link only)", () => {
    expect(src).not.toMatch(/6-digit code/);
    expect(src).not.toMatch(/verifyOtp\(/);
    expect(src).toContain('t("auth.signup.linkSent")');
    expect(translate("en", "auth.signup.linkSent")).toMatch(/verification link/);
  });
});

describe("new auth i18n keys exist in all 7 locales", () => {
  const keys = [
    "auth.inApp.googleBlocked",
    "auth.inApp.openInBrowser",
    "auth.signup.linkSent",
    "settings.connections.googleAutoLink",
  ];
  it.each(keys)("%s is translated (non-English) in every non-en locale", (key) => {
    const en = translate("en", key);
    expect(en).not.toBe(key);
    for (const locale of LOCALES) {
      const v = translate(locale, key);
      expect(v, `${locale}:${key}`).not.toBe(key);
      expect(v.length).toBeGreaterThan(0);
      if (locale !== "en") expect(v, `${locale}:${key}`).not.toBe(en);
    }
  });
});
