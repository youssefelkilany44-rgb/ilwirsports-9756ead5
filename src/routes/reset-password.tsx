import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Loader2, ShieldAlert, RefreshCw, Clock, MailCheck, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { toast } from "sonner";
import { resetSchema } from "@/lib/validators/auth";
import {
  getCooldownSeconds,
  RESEND_COOLDOWN_SECONDS,
  resendVerificationEmail,
} from "@/lib/resend-verification";
import {
  AuthShell,
  AuthField,
  AuthPrimaryButton,
  AuthSkeleton,
} from "@/components/auth/auth-shell";

const OG_IMAGE = "https://ilwirsports.app/og-default.jpg";
const PAGE_URL = "https://ilwirsports.app/reset-password";
const PAGE_TITLE = "Reset password — ILWIR Sports";
const PAGE_DESC = "Choose a new password for your ILWIR Sports account.";

export const Route = createFileRoute("/reset-password")({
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
  component: ResetPage,
});

function ResetPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking");
  const ready = status === "ready";
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const checkVerification = (
      session: { user: { email?: string | null; email_confirmed_at?: string | null } } | null,
    ) => {
      if (!session?.user) return;
      if (!session.user.email_confirmed_at) {
        setUnverifiedEmail(session.user.email ?? null);
      } else {
        setUnverifiedEmail(null);
      }
    };

    // Recovery links can fail before we ever get a session: Supabase appends
    // the error to the URL hash (e.g. #error=access_denied&error_code=otp_expired).
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    const urlError =
      hash.get("error_description") ||
      hash.get("error") ||
      query.get("error_description") ||
      query.get("error");
    if (urlError) {
      setStatus("invalid");
      return;
    }

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setStatus("ready");
        checkVerification(session);
      }
    });

    (async () => {
      // PKCE recovery links arrive as ?code=... and must be exchanged.
      const code = query.get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (cancelled) return;
        if (error) {
          setStatus("invalid");
          return;
        }
      }

      const session = await currentSession();
      if (cancelled) return;
      if (session) {
        setStatus("ready");
        checkVerification(session);
      }
    })();

    // Implicit-flow tokens (#access_token=...) are processed asynchronously by
    // the Supabase client. If no recovery session materialises shortly, treat
    // the link as invalid/expired instead of spinning forever.
    const timeout = setTimeout(() => {
      if (cancelled) return;
      setStatus((s) => (s === "checking" ? "invalid" : s));
    }, 6000);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      sub.subscription.unsubscribe();
    };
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

    const verified = data.user?.email_confirmed_at;
    if (!verified) {
      setUnverifiedEmail(data.user?.email ?? null);
      await supabase.auth.signOut();
      return;
    }
    const userId = data.user?.id;
    if (!userId) {
      toast.error("Could not load your profile. Please sign in again.");
      navigate({ to: "/login" });
      return;
    }
    const { data: profileRow } = await supabase
      .from("profiles")
      .select("onboarded")
      .eq("id", userId)
      .maybeSingle();
    navigate({ to: profileRow?.onboarded ? "/" : "/onboarding" });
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
      <AuthShell
        title={
          <>
            Almost <span className="text-gradient-gold">there</span>.
          </>
        }
        subtitle="Verify your email to activate your account."
        backHref="/login"
      >
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                Verify your email first
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-pearl">
                Your password is updated, but{" "}
                <span className="font-semibold">{unverifiedEmail}</span> hasn't been verified yet.
                Open the verification email to activate your account before signing in.
              </p>
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || cooldown > 0}
                aria-label="Resend verification email"
                className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-100 transition-colors hover:bg-amber-400/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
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

        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-[11px] leading-relaxed text-mist">
          <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
          <span>
            After verifying, return to{" "}
            <Link
              to="/login"
              className="font-semibold text-pearl underline decoration-gold/60 underline-offset-2 hover:text-gold"
            >
              sign in
            </Link>{" "}
            with your new password.
          </span>
        </div>
      </AuthShell>
    );
  }
  if (status === "invalid") {
    return (
      <AuthShell
        title={
          <>
            Link <span className="text-gradient-gold">expired</span>.
          </>
        }
        subtitle="This reset link is invalid or has already been used."
        backHref="/login"
      >
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.25em] text-amber-200">
                Reset link no longer valid
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-pearl">
                Password reset links expire after a short time and can only be used once. Request a
                fresh link to continue.
              </p>
            </div>
          </div>
        </div>

        <Link
          to="/forgot-password"
          className="mt-3 block w-full rounded-full border border-white/15 bg-white/[0.06] px-6 py-3 text-center font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl transition-all hover:border-gold/40 hover:bg-white/[0.10] active:scale-[0.98]"
        >
          Request a new link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={
        <>
          Set a <span className="text-gradient-gold">new password</span>.
        </>
      }
      subtitle={
        ready ? "Choose a new password — at least 8 characters." : "Verifying your reset link…"
      }
      backHref="/login"
    >
      {ready ? (
        <form onSubmit={submit} className="space-y-3">
          <AuthField
            icon={<Lock className="h-4 w-4" />}
            type="password"
            placeholder="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
          />
          <AuthPrimaryButton busy={busy} label="Update password" />
        </form>
      ) : (
        <div className="space-y-3" aria-busy="true" aria-live="polite">
          <AuthSkeleton />
          <AuthSkeleton height="h-12" />
        </div>
      )}
    </AuthShell>
  );
}
