import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2, MailCheck, ShieldAlert, RefreshCw, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { forgotSchema } from "@/lib/validators/auth";
import {
  getCooldownSeconds,
  RESEND_COOLDOWN_SECONDS,
  resendVerificationEmail,
} from "@/lib/resend-verification";

export const Route = createFileRoute("/forgot-password")({
  head: () => ({ meta: [{ title: "Forgot password — ILWIR" }] }),
  component: ForgotPage,
});

function ForgotPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);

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

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = forgotSchema.safeParse({ email });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setSent(true);
    setCooldown(getCooldownSeconds(parsed.data.email));
    toast.success("Reset link sent. Check your email.");
  };

  // Supabase doesn't (and shouldn't) reveal whether an email is verified or
  // even exists from the password-reset endpoint. So instead of guessing, we
  // surface clear guidance: if the user never confirmed signup, the reset
  // link won't work — they need to verify first. Provide a one-tap action.
  const handleResend = async () => {
    if (!email) return toast.error("Enter your email above first.");
    setResending(true);
    const result = await resendVerificationEmail(email);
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
    toast.success(`Verification email sent to ${email}.`);
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-10">
      <div className="w-full max-w-sm">
        <h1 className="font-display text-2xl font-bold text-pearl">Forgot password</h1>
        <p className="mt-2 text-sm text-mist">We'll email you a secure link to reset it.</p>

        {sent ? (
          <div className="mt-6 space-y-3">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm text-pearl">
              <div className="flex items-start gap-2.5">
                <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />
                <div>
                  Check <span className="font-semibold text-emerald-glow">{email}</span> for the
                  reset link.
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-[12px] leading-relaxed text-pearl">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <div className="flex-1">
                  <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                    Never verified your email?
                  </div>
                  <p className="mt-1">
                    The reset link won't work until you confirm your address. Resend the
                    verification email and open that one first.
                  </p>
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resending || cooldown > 0}
                    aria-label="Resend verification email"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-100 transition-colors hover:bg-amber-400/20 disabled:cursor-not-allowed disabled:opacity-60"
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
          </div>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
            />
            <button
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send reset link
            </button>
          </form>
        )}

        <Link to="/login" className="mt-6 inline-block text-[11px] uppercase tracking-[0.2em] text-mist hover:text-pearl">
          ← Back to sign in
        </Link>
      </div>
    </div>
  );
}
