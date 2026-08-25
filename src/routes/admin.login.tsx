import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { authBoot } from "@/lib/auth-boot";
import { getStaffRole } from "@/lib/admin.functions";
import { recordAdminLoginAttempt } from "@/lib/admin/login-audit.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Shield } from "lucide-react";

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

function AdminLoginPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const redirectTo = safeRedirectTarget(search.redirect);
  const checkStaff = useServerFn(getStaffRole);
  const recordAttempt = useServerFn(recordAdminLoginAttempt);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function verifyAndEnter(method: "password" | "google") {
    try {
      const res = await checkStaff();
      if (!res.isStaff) {
        await recordAttempt({
          data: { outcome: "access_denied", method, isStaff: false, roles: res.roles ?? [] },
        }).catch(() => {});
        await supabase.auth.signOut();
        throw new Error("Access denied");
      }
      await recordAttempt({
        data: {
          outcome: "success",
          method,
          isStaff: true,
          roles: res.roles ?? [],
          redirectedTo: redirectTo,
        },
      }).catch(() => {});
      navigate({ to: redirectTo as any });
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
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await verifyAndEnter("password");
    } catch (e: any) {
      toast.error(e.message ?? "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    try {
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/admin/login?return=1${search.redirect ? `&redirect=${encodeURIComponent(search.redirect)}` : ""}`,
        },
      });
    } catch (e: any) {
      toast.error(e.message ?? "Google sign-in failed");
    }
  }

  // If we just came back from the OAuth redirect (?return=1) — or the user is
  // already signed in — verify staff once and forward to /admin.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    (async () => {
      await authBoot.ready();
      if (!authBoot.getState().user) return;
      try {
        const res = await checkStaff();
        if (cancelled) return;
        if (res?.isStaff) {
          await recordAttempt({
            data: {
              outcome: "success",
              method: "google",
              isStaff: true,
              roles: res.roles ?? [],
              redirectedTo: redirectTo,
            },
          }).catch(() => {});
          navigate({ to: redirectTo as any });
        } else {
          await recordAttempt({
            data: {
              outcome: "access_denied",
              method: "google",
              isStaff: false,
              roles: res.roles ?? [],
            },
          }).catch(() => {});
          await supabase.auth.signOut();
          toast.error("Access denied");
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
      <div className="w-full max-w-md rounded-3xl border border-emerald-900/40 bg-black/60 p-8 shadow-[0_0_60px_-20px_rgba(16,185,129,0.4)] backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
            <Shield className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-emerald-50">Admin console</h1>
            <p className="text-xs text-emerald-200/60">Restricted area · staff only</p>
          </div>
        </div>

        <form onSubmit={signIn} className="mt-7 space-y-3">
          <Input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="bg-black/40 border-emerald-900/40 text-emerald-50 placeholder:text-emerald-200/30"
            required
          />
          <Input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="bg-black/40 border-emerald-900/40 text-emerald-50 placeholder:text-emerald-200/30"
            required
          />
          <Button
            type="submit"
            disabled={busy}
            className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-semibold"
          >
            {busy ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-emerald-900/40" />
          <span className="text-[11px] uppercase tracking-widest text-emerald-200/40">or</span>
          <div className="h-px flex-1 bg-emerald-900/40" />
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={google}
          className="w-full border-emerald-900/40 bg-black/30 text-emerald-50 hover:bg-emerald-500/10"
        >
          Continue with Google
        </Button>

        <p className="mt-6 text-center text-[11px] text-emerald-200/40">
          Unauthorized access is prohibited.
        </p>
      </div>
    </div>
  );
}
