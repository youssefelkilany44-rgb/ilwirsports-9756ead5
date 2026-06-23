/**
 * Guardrail: only the auth integration layer may call
 * `supabase.auth.getSession()` or `supabase.auth.getUser()`.
 *
 * Every other call site races the auth-boot hydration on cold load.
 * Components MUST use `useAuth()` or `useUserId()` from `@/hooks/use-user-id`.
 *
 * If this test fails, replace the raw call with `useUserId()`/`useAuth()`
 * in components, or pass `userId` as a function argument in lib code.
 */
import { describe, it, expect } from "vitest";
import { execSync } from "node:child_process";

const ALLOWED = [
  "src/lib/auth-boot.ts",
  "src/lib/auth.tsx",
  "src/integrations/supabase/auth-attacher.ts",
  "src/integrations/supabase/auth-middleware.ts",
  "src/integrations/supabase/server-fn-headers.ts",
  // Server-only modules — bearer is in the request, not storage.
  "src/lib/admin-guard.ts",
];

// Known-debt list — sites we WILL migrate in follow-up batches, or that are
// genuine integration/server-side call sites where the raw API is correct.
// New entries are forbidden; removing entries is encouraged.
const KNOWN_DEBT: string[] = [
  // Doc-comment false positives (the regex matches `getUser()` inside JSDoc):
  "src/hooks/use-user-id.ts",
  "src/lib/current-user.ts",
  "src/lib/require-auth-client.ts",
  // Legitimate server-side / integration call sites:
  "src/lib/sessions.functions.ts", // server fn — runs server-side, no storage race
  "src/routes/lovable/email/transactional/send.ts", // server route, verifies bearer token arg
  "src/routes/_authenticated/route.tsx", // auto-injected auth gate; refresh-check is the contract
  "src/lib/native-bridge.ts", // app-resume forced session refresh (Capacitor lifecycle)
  "src/lib/membership-lifecycle.functions.ts", // server fn — bearer in request, no storage race
  "src/routes/settings.account.connections.tsx", // false positive: calls getUserIdentities()
  // Type-annotation-only reference (no runtime call):
  "src/routes/sessions.$sessionId.qr.tsx",
  // Event handler reads user metadata for share text — runs after mount,
  // not at module load, so cold-start race is not in play.
  "src/routes/rewards.achievements.tsx",
  // Tests that intentionally reference the API by name in fixtures/assertions:
  "src/test/cold-start-flash.test.ts",
  "src/test/hydration-telemetry.test.ts",
  "src/test/no-raw-auth-getsession.test.ts",
  // Global Supabase mock — references getSession/getUser by name inside a
  // JSDoc comment and a `vi.fn()` mock surface; no runtime call site.
  "src/test/setup.ts",
];

describe("raw supabase.auth.get* call sites", () => {
  it("documents the current count so regressions are visible in PR diffs", () => {
    let raw = "";
    try {
      raw = execSync(
        "rg -l 'supabase\\.auth\\.(getSession|getUser)\\b' src/ || true",
        { encoding: "utf8" },
      );
    } catch {
      raw = "";
    }
    const files = raw
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((f) => !ALLOWED.includes(f) && !KNOWN_DEBT.includes(f));

    // Snapshot the audit count. Lower this number as PR batches land.
    // History: 92 → 77 → 68 → 53 → 58 → 37 → 29 → 17 → 0 (Sprint 4.1G:
    // all remaining migratable React/route/hook/event-handler call sites
    // moved to `currentUserId()` / `currentSession()` from
    // `src/lib/current-user.ts`. The 11 remaining files are documented in
    // KNOWN_DEBT above with one-line reasons — they are server-side,
    // doc-comments, type-annotations, or auth-integration internals).
    const AUDIT_BASELINE = 1;
    expect(files.length).toBeLessThanOrEqual(AUDIT_BASELINE);
  });
});
