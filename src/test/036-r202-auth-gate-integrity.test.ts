// R202: catch accidental removal of auth gate and mobile recovery by later codegen.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const source = (path: string) => readFileSync(path, "utf8");

describe("Spec036 R202 auth gate and join redirect integrity", () => {
  it("protected admin and onboarding screens retain the real boot gate", () => {
    expect(source("src/routes/admin.tsx")).toContain("<AuthBootGate");
    expect(source("src/routes/onboarding.tsx")).toContain("<AuthBootGate");
    const gate = source("src/components/auth/AuthBootGate.tsx");
    expect(gate).toContain("authBoot.ready()");
    expect(gate).toContain("auth-boot-error");
    expect(gate).toContain("auth-boot-retry");
  });

  it("mobile callback has bounded broker, PKCE, profile lookup, recovery and allowlisted destination", () => {
    const code = source("src/routes/auth.callback.tsx");
    expect(code).toContain('withTimeout(');
    expect(code).toContain('supabase.auth.setSession');
    expect(code).toContain('supabase.auth.exchangeCodeForSession');
    expect(code).toContain('AUTH_CALLBACK_PROFILE_MS');
    expect(code).toContain('AUTH_CALLBACK_WATCHDOG_MS');
    expect(code).toContain('auth-callback-retry');
    expect(code).toContain('safeRedirectOr');
    expect(code).toContain('resolveNextStep');
    // No client-side "mark player joined" workaround is allowed.
    expect(code).not.toMatch(/from\(["']session_participants["']\).insert/);
  });

  it("the shared join route uses actual auth identity and keeps safe session gates", () => {
    const route = source("src/routes/join.$slug.tsx");
    expect(route).toContain('useAuth()');
    expect(route).toContain('!authLoading && user && sessionId');
    expect(route).toContain('params={{ sessionId }}');
    expect(route).toContain('JOIN_CLIENT_PREVIEW_MS');
    const authBoot = source("src/lib/auth-boot.ts");
    expect(authBoot).toContain('authConfirmed: true');
    expect(authBoot).toContain('path === "/auth/callback"');
  });

  it("today-at-a-glance health metrics are staff-gated and report missing samples", () => {
    const pulse = source("src/lib/staff-pulse.functions.ts");
    expect(pulse.indexOf("await assertStaffRole")).toBeGreaterThan(0);
    expect(pulse.indexOf("await assertStaffRole")).toBeLessThan(pulse.indexOf('import("@/integrations/supabase/client.server")'));
    expect(pulse).toContain("authGate: PulseSection<AuthGatePulse>");
    expect(pulse).toContain("joinSpeed: PulseSection<JoinSpeedPulse>");
    expect(pulse).toContain("tracked: samples.length > 0");
    const panel = source("src/components/home/HomeFeedDiagnosticsPanel.tsx");
    expect(panel).toContain('staff-pulse-auth-gate');
    expect(panel).toContain('staff-pulse-join-speed');
    expect(panel).toContain("Awaiting join-link timings");
  });
});


describe("R203 bot-generated authentication safety regressions", () => {
  it("protects against A→B→A stale preview auth broker replies on account switch", () => {
    const storage = source("src/integrations/supabase/previewAuthStorage.ts");
    expect(storage).toContain("const revisions = new Map<string, number>()");
    expect(storage).toContain("revision(key) !== startedAt || localStorage.getItem(key) !== localAtStart");
    expect(storage).toContain("revision(key) === startedAt && localStorage.getItem(key) === value");
    expect(storage).toContain("changed(key)");
  });

  it("does not mistake a requested /login soft navigation for a finished route", () => {
    const callback = source("src/routes/auth.callback.tsx");
    expect(callback).not.toContain('cancelled || navigated || window.location.pathname !== "/auth/callback"');
    expect(callback).toContain("AUTH_CALLBACK_ROUTER_FALLBACK_MS = 1_500");
    expect(callback).toContain("armHardNavigationFallback(retry.pathname + retry.search)");
    expect(callback).toContain("armHardNavigationFallback(destination)");
    expect(callback).toContain('window.location.pathname === "/auth/callback") setSlow(true)');
    expect(callback).toContain('forceOAuthCallbackRedirect(window.location.pathname, target');
  });
});
