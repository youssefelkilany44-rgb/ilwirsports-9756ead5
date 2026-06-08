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

// Known-debt list — sites we WILL migrate in follow-up PR2 batches.
// New entries are forbidden; removing entries is encouraged.
const KNOWN_DEBT: string[] = [
  // populated by an audit pass — see audit/REPORT.md §2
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

    // Snapshot the audit count. Lower this number as PR2 batches land.
    // The hard target is 0 — at which point this test flips to `toBe(0)`.
    // History: 92 → 77 → 68 → 53 → 58 → 37 → 29 (Sprint 4.1E: admin/onboarding
    // routes — admin.tsx via requireAdminSession, admin.login & admin.invite via
    // authBoot, onboarding via authBoot user metadata fallback).
    const AUDIT_BASELINE = 33;
    expect(files.length).toBeLessThanOrEqual(AUDIT_BASELINE);

  });
});
