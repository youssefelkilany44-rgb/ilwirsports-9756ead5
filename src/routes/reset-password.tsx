import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2, ShieldAlert, RefreshCw, Clock, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { resetSchema } from "@/lib/validators/auth";
import {
  getCooldownSeconds,
  RESEND_COOLDOWN_SECONDS,
  resendVerificationEmail,
} from "@/lib/resend-verification";

export const Route = createFileRoute("/reset-password")({
  head: () => ({ meta: [{ title: "Reset password — ILWIR" }] }),
  component: ResetPage,
});

function ResetPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  // If the recovered session belongs to an unverified user we block app
  // access and surface verification guidance instead of redirecting home.
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const checkVerification = (session: { user: { email?: string | null; email_confirmed_at?: string | null } } | null) => {
      if (!session?.user) return;
      if (!session.user.email_confirmed_at) {
        setUnverifiedEmail(session.user.email ?? null);
      } else {
        setUnverifiedEmail(null);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setReady(true);
        checkVerification(session);
      }
    });
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setReady(true);
        checkVerification(data.session);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) {
      if (tick.current) clearInterval(tick.current);
      tick.current = null;
      return;
    }
    tick.current = setInterval(() => setCooldown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => {
      if (tick.current) clearInterval(tick.current);
    };
  }, [cooldown]);

  useEffect(() => {
    if (unverifiedEmail) setCooldown(getCooldownSeconds(unverifiedEmail));
  }, [unverifiedEmail]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = resetSchema.safeParse({ password });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { data, error } = await supabase.auth.updateUser({ password: parsed.data.password });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Password updated.");

    // Re-check verification AFTER the password update — recovery sessions for
    // unverified users must not fall through into the app.
    const verified = data.user?.email_confirmed_at;
    if (!verified) {
      setUnverifiedEmail(data.user?.email ?? null);
      await supabase.auth.signOut();
      return;
    }
    navigate({ to: "/" });
  };

  const handleResend = async () => {
    const target = unverifiedEmail;
    if (!target) return;
    setResending(true);
    const result = await resendVerificationEmail(target);
    setResending(false);
    if (!result.ok) {
      if (result.reason === "cooldown") {
        setCooldown(result.waitSeconds);
        return toast.error(`Please wait ${result.waitSeconds}s before requesting another email.`);
      }
      if (result.reason === "quota") {
        return toast.error("Too many verification emails sent. Try again in an hour.");
      }
      return toast.error(result.message);
    }
    setCooldown(RESEND_COOLDOWN_SECONDS);
    toast.success(`Verification email sent to ${target}.`);
  };

  if (unverifiedEmail) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="rounded-3xl border border-amber-500/30 bg-amber-500/5 p-5">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                  Verify your email first
                </div>
                <h1 className="mt-1 font-display text-xl font-bold text-pearl">
                  Almost there.
                </h1>
                <p className="mt-2 text-[12px] leading-relaxed text-mist">
                  Your password is updated, but{" "}
                  <span className="font-semibold text-pearl">{unverifiedEmail}</span> hasn't been
                  verified yet. Open the verification email to activate your account before
                  signing in.
                </p>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resending || cooldown > 0}
                  aria-label="Resend verification email"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-100 transition-colors hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {resending ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : cooldown > 0 ? (
                    <Clock className="h-3 w-3" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend verification"}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-border bg-card/60 p-3 text-[11px] leading-relaxed text-mist">
            <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
            <span>
              After verifying, return to{" "}
              <Link to="/login" className="font-semibold text-pearl underline decoration-emerald-core/60 underline-offset-2 hover:text-emerald-glow">
                sign in
              </Link>{" "}
              with your new password.
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-10">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-2xl font-bold text-pearl">Set a new password</h1>
        <p className="mt-2 text-sm text-mist">
          {ready ? "Choose a new password — at least 8 characters." : "Verifying your reset link…"}
        </p>
        <form onSubmit={submit} className="mt-6 space-y-3">
          <input
            type="password"
            required
            minLength={8}
            placeholder="New password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={!ready}
            className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none disabled:opacity-50"
          />
          <button
            disabled={busy || !ready}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Update password
          </button>
        </form>
      </div>
    </div>
  );
}
