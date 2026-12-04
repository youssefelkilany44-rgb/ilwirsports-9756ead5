import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { getStaffRole } from "@/lib/admin.functions";
import { recordAdminLoginAttempt } from "@/lib/admin/login-audit.functions";
import { TurnstileWidget } from "@/components/auth/turnstile-widget";
import { verifyTurnstile } from "@/lib/turnstile.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Shield, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [{ title: "Admin · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    redirect:
      typeof search.redirect === "string" && search.redirect.startsWith("/admin/")
        ? search.redirect
        : undefined,
  }),
  component: AdminLoginPage,
});

function safeRedirectTarget(value?: string): string {
  return value && value.startsWith("/admin/") && !value.startsWith("/admin/login")
    ? value
    : "/admin";
}

function detectSessionMethod(user: any): "password" | "google" {
  const provider = String(user?.app_metadata?.provider ?? "").toLowerCase();
  if (provider === "google") return "google";
  return "password";
}

function AdminLoginPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const redirectTo = safeRedirectTarget(search.redirect);
  const checkStaff = useServerFn(getStaffRole);
  const recordAttempt = useServerFn(recordAdminLoginAttempt);
  const checkTurnstile = useServerFn(verifyTurnstile);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Inline AAL2 TOTP MFA step-up state
  const [mfaFactorId, setMfaFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaRoles, setMfaRoles] = useState<string[]>([]);
  const [oauthStepUpNotice, setOauthStepUpNotice] = useState(false);

  async function completeStaffEntry(method: "password" | "google", roles: string[]) {
    await recordAttempt({
      data: {
        outcome: "success",
        method,
        isStaff: true,
        roles,
        redirectedTo: redirectTo,
      },
    }).catch(() => {});
    navigate({ to: redirectTo as any });
  }

  async function checkMfaThenEnter(method: "password" | "google", roles: string[]) {
    try {
      const [{ data: aalData }, { data: factorsData }] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        supabase.auth.mfa.listFactors(),
      ]);
      const verifiedTotp = (factorsData?.totp ?? []).find((f) => f.status === "verified");
      if (verifiedTotp && aalData?.currentLevel !== "aal2") {
        setMfaFactorId(verifiedTotp.id);
        setMfaRoles(roles);
        return;
      }
      // Block silent aal1 consumer Google OAuth sessions from auto-entering /admin
      if (method === "google" && aalData?.currentLevel !== "aal2") {
        setOauthStepUpNotice(true);
        return;
      }
    } catch {
      if (method === "google") {
        setOauthStepUpNotice(true);
        return;
      }
    }
    await completeStaffEntry(method, roles);
  }

  async function verifyAndEnter(method: "password" | "google") {
    try {
      const res = await checkStaff();
      if (!res.isStaff) {
        await recordAttempt({
          data: { outcome: "access_denied", method, isStaff: false, roles: res.roles ?? [] },
        }).catch(() => {});
        // NEVER sign out here: a legit non-staff session must survive a visit
        // to the staff gate. Bounce to the app; the notice toast + audit row
        // are the denial signal (conv-B).
        navigate({ to: "/" as any });
        throw new Error("Access denied — staff only");
      }
      await checkMfaThenEnter(method, res.roles ?? []);
    } catch (e: any) {
      await recordAttempt({
        data: { outcome: "role_check_failed", method, isStaff: false, roles: [] },
      }).catch(() => {});
      toast.error(e.message ?? "Access denied");
    }
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setOauthStepUpNotice(false);
    try {
      if (turnstileToken) {
        const verified = await checkTurnstile({ data: { token: turnstileToken } }).catch(() => null);
        if (verified && !verified.ok) {
          throw new Error("Security check failed. Please retry.");
        }
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      await verifyAndEnter("password");
    } catch (e: any) {
      toast.error(e.message ?? "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  async function verifyMfaCode(e: React.FormEvent) {
    e.preventDefault();
    if (!mfaFactorId || !mfaCode.trim()) return;
    setMfaBusy(true);
    try {
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: mfaFactorId,
      });
      if (chErr || !challenge) throw chErr ?? new Error("MFA challenge failed");
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code: mfaCode.replace(/\s+/g, ""),
      });
      if (verErr) throw verErr;
      await completeStaffEntry("password", mfaRoles);
    } catch (e: any) {
      toast.error(e.message ?? "Invalid authenticator code");
    } finally {
      setMfaBusy(false);
    }
  }

  // If the user is already signed in, verify staff once — never hardcode
  // method:"google", and never auto-enter /admin from an aal1 Google session.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    (async () => {
      await authBoot.ready();
      const currentUser = authBoot.getState().user;
      if (!currentUser) return;
      const detectedMethod = detectSessionMethod(currentUser);
      try {
        const res = await checkStaff();
        if (cancelled) return;
        if (res?.isStaff) {
          await checkMfaThenEnter(detectedMethod, res.roles ?? []);
        } else {
          await recordAttempt({
            data: {
              outcome: "access_denied",
              method: detectedMethod,
              isStaff: false,
              roles: res.roles ?? [],
            },
          }).catch(() => {});
          navigate({ to: "/" as any });
          toast.error("Access denied — staff only");
        }
      } catch (e: any) {
        if (!cancelled) toast.error(e?.message ?? "Access denied");
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-gradient-to-br from-background via-background to-background p-6">
      <div
        data-testid="admin-login-card"
        className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-[0_0_60px_-20px_rgba(16,185,129,0.4)] backdrop-blur"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
            {mfaFactorId ? (
              <ShieldCheck className="h-6 w-6 text-emerald-300" />
            ) : (
              <Shield className="h-6 w-6 text-emerald-300" />
            )}
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">Admin console</h1>
            <p className="text-xs text-muted-foreground">
              {mfaFactorId
                ? "Two-factor verification required (AAL2)"
                : "Restricted area · staff email & password"}
            </p>
          </div>
        </div>

        {oauthStepUpNotice && !mfaFactorId && (
          <div
            role="status"
            data-testid="admin-oauth-stepup-notice"
            className="mt-5 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs text-amber-100"
          >
            Your browser has an active consumer Google session. Sign in below with your staff email
            and password to unlock the admin console.
          </div>
        )}

        {mfaFactorId ? (
          <form onSubmit={verifyMfaCode} className="mt-7 space-y-4" data-testid="admin-mfa-form">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-mfa-code"
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              >
                <KeyRound className="h-3.5 w-3.5 text-emerald-300" />
                Authenticator 6-digit code
              </label>
              <Input
                id="admin-mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                maxLength={8}
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="h-11 bg-card border-border font-mono text-center text-lg tracking-[0.35em] text-foreground placeholder:text-muted-foreground"
                required
              />
            </div>
            <Button
              type="submit"
              disabled={mfaBusy}
              className="h-11 w-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold"
            >
              {mfaBusy ? "Verifying…" : "Verify & enter admin"}
            </Button>
            <button
              type="button"
              onClick={() => {
                setMfaFactorId(null);
                setMfaCode("");
              }}
              className="min-h-11 w-full text-center text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              Use a different staff account
            </button>
          </form>
        ) : (
          <form onSubmit={signIn} className="mt-7 space-y-3" data-testid="admin-password-form">
            <Input
              type="email"
              name="email"
              autoComplete="email"
              placeholder="Staff email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 bg-card border-border text-foreground placeholder:text-muted-foreground"
              required
            />
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 pe-12 bg-card border-border text-foreground placeholder:text-muted-foreground"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute end-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            <div className="flex justify-end">
              <Link
                to="/admin/forgot-password"
                className="inline-flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-4 hover:text-emerald-300"
              >
                Forgot password?
              </Link>
            </div>

            <TurnstileWidget
              onToken={setTurnstileToken}
              onExpire={() => setTurnstileToken(null)}
            />

            <Button
              type="submit"
              disabled={busy}
              className="h-11 w-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold"
            >
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        )}

        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          Unauthorized access is prohibited. All attempts are audited.
        </p>
      </div>
    </div>
  );
}
