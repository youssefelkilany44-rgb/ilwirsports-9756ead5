import { useEffect, useRef, useState } from "react";
import { Mail, KeyRound, RefreshCw, Loader2, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { emailSchema } from "@/lib/validators/auth";
import { authOrigin } from "@/lib/auth-origin";
import { AUTH_TOKENS } from "@/components/auth/auth-shell";
import {
  classifyOtpError,
  isCompleteOtp,
  otpAttemptsRemaining,
  otpLocked,
  otpQuotaReached,
  otpResendWaitSeconds,
  readOtpSendLog,
  recordOtpSend,
  sanitizeOtpInput,
} from "@/lib/email-otp";

/**
 * Passwordless sign-in / sign-up with a 6-digit email code.
 * The email (rendered by our auth email webhook) carries both the code and a
 * one-tap sign-in link, so either path works.
 */
export function EmailCodeSignIn({
  email,
  onEmailChange,
  onBack,
}: {
  email: string;
  onEmailChange: (value: string) => void;
  onBack: () => void;
}) {
  const [stage, setStage] = useState<"email" | "code">("email");
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [infoError, setInfoError] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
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

  const sendCode = async (isResend: boolean) => {
    if (sending || verifying) return;
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setFieldError("Enter a valid email.");
      return;
    }
    const target = parsed.data;
    const log = readOtpSendLog(target);
    const wait = otpResendWaitSeconds(log);
    if (wait > 0) {
      setCooldown(wait);
      setInfoError(`Please wait ${wait}s before requesting another code.`);
      return;
    }
    if (otpQuotaReached(log)) {
      setInfoError("Too many codes requested. Try again in an hour.");
      return;
    }
    setSending(true);
    setFieldError(null);
    setInfoError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: target,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${authOrigin()}/auth/callback`,
      },
    });
    setSending(false);
    if (error) {
      const info = classifyOtpError(error as { message?: string; code?: string; status?: number });
      setInfoError(info.message);
      return;
    }
    recordOtpSend(target);
    setCooldown(60);
    setAttempts(0);
    setCode("");
    setStage("code");
    toast.success(isResend ? "New code sent." : `We sent a sign-in code to ${target}.`);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying || sending) return;
    if (otpLocked(attempts)) {
      setInfoError("Too many incorrect attempts. Request a new code.");
      return;
    }
    const parsedEmail = emailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setStage("email");
      setFieldError("Enter a valid email.");
      return;
    }
    if (!isCompleteOtp(code)) {
      setFieldError("Enter the 6 digits from your email.");
      return;
    }
    setVerifying(true);
    setFieldError(null);
    setInfoError(null);
    const { error } = await supabase.auth.verifyOtp({
      email: parsedEmail.data,
      token: sanitizeOtpInput(code),
      type: "email",
    });
    setVerifying(false);
    if (error) {
      const info = classifyOtpError(error as { message?: string; code?: string; status?: number });
      setAttempts((a) => a + 1);
      if (info.terminal) setCode("");
      if (info.kind === "invalid") {
        const left = otpAttemptsRemaining(attempts + 1);
        setFieldError(
          left > 0 ? `${info.message} ${left} attempt${left === 1 ? "" : "s"} left.` : info.message,
        );
      } else {
        setInfoError(info.message);
      }
      return;
    }
    toast.success("Signed in.");
  };

  const waiting = cooldown > 0;

  return (
    <div className="space-y-3" data-testid="email-code-signin">
      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/5 px-4 py-3 text-[11px] leading-relaxed text-pearl">
        <span className="font-bold text-pearl">Sign in or create your account with a code.</span>
        <span className="mt-1 block text-mist">
          No password needed. New here? The same code creates your account.
        </span>
      </div>

      {stage === "email" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode(false);
          }}
          className="space-y-3"
        >
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" />
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="Email"
              value={email}
              disabled={sending}
              onChange={(e) => {
                onEmailChange(e.target.value);
                setFieldError(null);
              }}
              aria-invalid={!!fieldError}
              className={`${AUTH_TOKENS.field} pl-10 disabled:cursor-not-allowed disabled:opacity-50 ${fieldError ? "border-red-400/60" : ""}`}
            />
          </div>
          {fieldError && (
            <p role="alert" className="pl-1 text-[11px] font-medium text-red-300">
              {fieldError}
            </p>
          )}
          {infoError && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100"
            >
              {infoError}
            </div>
          )}
          <button
            type="submit"
            disabled={sending}
            className={AUTH_TOKENS.primaryBtn}
            aria-busy={sending}
          >
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            <span className="relative">{sending ? "Sending code…" : "Email me a code"}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-[12px] leading-relaxed text-mist">
            We sent a 6-digit code to <span className="font-semibold text-pearl">{email}</span>. Enter
            it below, or tap the sign-in link in the same email.
          </p>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" />
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6-digit code"
              value={code}
              disabled={verifying}
              onChange={(e) => {
                setCode(sanitizeOtpInput(e.target.value));
                setFieldError(null);
              }}
              aria-invalid={!!fieldError}
              className={`${AUTH_TOKENS.field} pl-10 text-center font-mono text-lg tracking-[0.4em] disabled:cursor-not-allowed disabled:opacity-50 ${fieldError ? "border-red-400/60" : ""}`}
            />
          </div>
          {fieldError && (
            <p role="alert" className="pl-1 text-[11px] font-medium text-red-300">
              {fieldError}
            </p>
          )}
          {infoError && (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100"
            >
              {infoError}
            </div>
          )}
          <button
            type="submit"
            disabled={verifying || sending || otpLocked(attempts)}
            className={AUTH_TOKENS.primaryBtn}
            aria-busy={verifying}
          >
            {verifying && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            <span className="relative">{verifying ? "Verifying…" : "Verify code"}</span>
          </button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void sendCode(true)}
              disabled={sending || verifying || waiting}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-100 transition-colors hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : waiting ? (
                <Clock className="h-3 w-3" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              {waiting ? `Resend in ${cooldown}s` : "Resend code"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStage("email");
                setCode("");
                setFieldError(null);
                setInfoError(null);
                setAttempts(0);
              }}
              className="min-h-[44px] px-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-mist hover:text-gold"
            >
              Change email
            </button>
          </div>
        </form>
      )}

      <button
        type="button"
        onClick={onBack}
        className="min-h-[44px] w-full rounded-full px-4 py-2 text-center text-[11px] font-bold uppercase tracking-[0.25em] text-mist transition-colors hover:text-gold"
      >
        Use password instead
      </button>
    </div>
  );
}
