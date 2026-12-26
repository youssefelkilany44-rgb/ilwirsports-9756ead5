import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2, MailCheck, ShieldAlert, RefreshCw, Clock, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { forgotSchema } from "@/lib/validators/auth";
import { authOrigin } from "@/lib/auth-origin";
import {
  getCooldownSeconds,
  recordResendSend,
  RESEND_COOLDOWN_SECONDS,
  resendVerificationEmail,
} from "@/lib/resend-verification";
import { AuthShell, AuthField } from "@/components/auth/auth-shell";

const OG_IMAGE = "https://ilwirsports.app/og-default.jpg";
const PAGE_URL = "https://ilwirsports.app/forgot-password";
const PAGE_TITLE = "Forgot password — ILWIR Sports";
const PAGE_DESC = "Reset your ILWIR Sports password. We'll send a secure link to your email.";

function friendlyResetError(error: { message?: string | null; status?: number | null } | null): string {
  const msg = (error?.message ?? "").toLowerCase();
  const status = error?.status ?? 0;
  if (status === 429 || /security purposes|rate limit|too many|only request this after/.test(msg)) {
    const seconds = /after (\d+) seconds/.exec(msg)?.[1];
    const wait = seconds ? `${seconds}s` : "a minute";
    return `Too many requests. Please wait ${wait} and try once more.`;
  }
  if (/failed to fetch|network|offline|timeout/.test(msg)) {
    return "Couldn't reach the sign-in service. Check your connection and try again.";
  }
  return error?.message || "Something went wrong. Please try again.";
}

export const Route = createFileRoute("/forgot-password")({
  head: () => ({
    meta: [
      { title: PAGE_TITLE },
      { name: "description", content: PAGE_DESC },
      { name: "robots", content: "noindex,nofollow" },
      { property: "og:title", content: PAGE_TITLE },
      { property: "og:description", content: PAGE_DESC },
      { property: "og:url", content: PAGE_URL },
      { property: "og:image", content: OG_IMAGE },
      { property: "og:site_name", content: "ILWIR Sports" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: PAGE_TITLE },
      { name: "twitter:description", content: PAGE_DESC },
      { name: "twitter:image", content: OG_IMAGE },
    ],
    links: [{ rel: "canonical", href: PAGE_URL }],
  }),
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

  useEffect(() => {
    if (!email) return;
    setCooldown(getCooldownSeconds(email.trim()));
  }, [email]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || resending) return;
    const parsed = forgotSchema.safeParse({ email });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    if (cooldown > 0) {
      return toast.error(`Please wait ${cooldown}s before requesting another email.`);
    }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${authOrigin()}/reset-password`,
    });
    setBusy(false);
    if (error) return toast.error(friendlyResetError(error));
    recordResendSend(parsed.data.email);
    setSent(true);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    toast.success("Reset link sent. Check your email.");
  };

  const handleResend = async () => {
    if (!email) return toast.error("Enter your email above first.");
    if (resending || busy) return;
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

  const submitDisabled = busy || cooldown > 0;
  const submitLabel = busy
    ? "Sending…"
    : cooldown > 0
      ? `Send reset link (${cooldown}s)`
      : "Send reset link";

  return (
    <AuthShell
      title={
        sent ? (
          <>
            Check your <span className="text-gradient-gold">inbox</span>.
          </>
        ) : (
          <>
            Forgot <span className="text-gradient-gold">password</span>?
          </>
        )
      }
      subtitle={
        sent
          ? "A secure reset link is on its way."
          : "Enter your email and we'll send a secure link to reset it."
      }
      backHref="/login"
    >
      {sent ? (
        <div className="space-y-3">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm text-pearl">
            <div className="flex items-start gap-2.5">
              <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />
              <div>
                Reset link sent to <span className="font-semibold text-emerald-glow">{email}</span>.
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 text-[11px] leading-relaxed text-pearl/90">
            <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-sky-200">
              Email not arriving?
            </div>
            <p className="mt-1">
              Our sender domain{" "}
              <span className="font-mono text-sky-100">updates.ilwirsports.app</span> may still be
              completing DNS verification (this can take up to 72 hours after first setup). If you
              don't see the email within 10 minutes, check spam, then try again in an hour. We retry
              sends automatically.
            </p>
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-[12px] leading-relaxed text-pearl">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div className="flex-1">
                <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                  Never verified your email?
                </div>
                <p className="mt-1">
                  The reset link won't work until you confirm your address. Resend the verification
                  email and open that one first.
                </p>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resending || cooldown > 0}
                  aria-label="Resend verification email"
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-100 transition-colors hover:bg-amber-400/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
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

          <Link
            to="/login"
            className="block w-full rounded-full border border-white/15 bg-white/[0.06] px-6 py-3 text-center font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl transition-all hover:border-gold/40 hover:bg-white/[0.10] active:scale-[0.98]"
          >
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <AuthField
            icon={<Mail className="h-4 w-4" />}
            type="email"
            placeholder="Email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
          />
          <button
            type="submit"
            disabled={submitDisabled}
            className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition-transform duration-150 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            <span className="relative">{submitLabel}</span>
          </button>
        </form>
      )}
    </AuthShell>
  );
}
