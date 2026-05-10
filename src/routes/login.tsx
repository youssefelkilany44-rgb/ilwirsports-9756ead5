import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { toast } from "sonner";
import {
  signInSchema,
  signUpSchema,
  otpEmailSchema,
  otpCodeSchema,
} from "@/lib/validators/auth";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

type Tab = "signin" | "signup" | "otp";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Sign in — ILWIR" }] }),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("signin");
  const [busy, setBusy] = useState(false);

  // shared
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");

  // otp
  const [otpStage, setOtpStage] = useState<"email" | "code">("email");
  const [otpCode, setOtpCode] = useState("");

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session) navigate({ to: "/" });
    });
    return () => sub.subscription.unsubscribe();
  }, [navigate]);

  const signInGoogle = async () => {
    setBusy(true);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) toast.error(result.error.message ?? "Google sign-in failed");
    setBusy(false);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    setBusy(false);
    if (error) toast.error(error.message);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = signUpSchema.safeParse({ email, password, displayName });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { display_name: parsed.data.displayName },
      },
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Check your email to verify your account.");
  };

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = otpEmailSchema.safeParse({ email });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data.email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Code sent. Check your email.");
    setOtpStage("code");
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = otpCodeSchema.safeParse({ email, token: otpCode });
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({
      email: parsed.data.email,
      token: parsed.data.token,
      type: "email",
    });
    setBusy(false);
    if (error) toast.error(error.message);
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-between bg-background px-6 py-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 60% at 50% 10%, oklch(0.42 0.12 160 / 0.4), transparent 70%), radial-gradient(50% 40% at 80% 100%, oklch(0.55 0.10 82 / 0.18), transparent 70%)",
        }}
      />

      <div className="relative z-10 flex w-full flex-col items-center text-center">
        <div className="mt-6 grid h-16 w-16 place-items-center rounded-2xl bg-gradient-emerald shadow-emerald-soft">
          <span className="font-display text-3xl font-bold text-primary-foreground">I</span>
        </div>
        <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.4em] text-emerald-glow">
          ILWIR Sports
        </p>
        <h1 className="mt-2 font-display text-[32px] font-bold leading-[1.05] text-pearl">
          No Ego.<br />Just <span className="text-gradient-gold">ILWIR</span>.
        </h1>
      </div>

      <div className="relative z-10 mt-6 w-full max-w-sm space-y-4">
        {/* Tabs */}
        <div className="flex gap-1 rounded-full border border-border bg-card p-1">
          {(["signin", "signup", "otp"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setOtpStage("email");
              }}
              className={`flex-1 rounded-full px-3 py-2 text-[11px] font-bold uppercase tracking-[0.2em] transition ${
                tab === t ? "bg-gradient-emerald text-primary-foreground" : "text-mist"
              }`}
            >
              {t === "signin" ? "Sign in" : t === "signup" ? "Sign up" : "OTP"}
            </button>
          ))}
        </div>

        {tab === "signin" && (
          <form onSubmit={handleSignIn} className="space-y-3">
            <Field type="email" placeholder="you@example.com" value={email} onChange={setEmail} />
            <Field type="password" placeholder="Password" value={password} onChange={setPassword} />
            <div className="flex justify-end">
              <Link to="/forgot-password" className="text-[11px] uppercase tracking-[0.2em] text-mist hover:text-pearl">
                Forgot password?
              </Link>
            </div>
            <PrimaryButton busy={busy} label="Sign in" />
          </form>
        )}

        {tab === "signup" && (
          <form onSubmit={handleSignUp} className="space-y-3">
            <Field placeholder="Display name" value={displayName} onChange={setDisplayName} />
            <Field type="email" placeholder="you@example.com" value={email} onChange={setEmail} />
            <Field type="password" placeholder="Password (min 8 chars)" value={password} onChange={setPassword} />
            <PrimaryButton busy={busy} label="Create account" />
          </form>
        )}

        {tab === "otp" && (
          <>
            {otpStage === "email" ? (
              <form onSubmit={sendOtp} className="space-y-3">
                <Field type="email" placeholder="you@example.com" value={email} onChange={setEmail} />
                <PrimaryButton busy={busy} label="Send code" />
              </form>
            ) : (
              <form onSubmit={verifyOtp} className="space-y-3">
                <p className="text-center text-[11px] uppercase tracking-[0.2em] text-mist">
                  Code sent to {email}
                </p>
                <div className="flex justify-center">
                  <InputOTP maxLength={6} value={otpCode} onChange={setOtpCode}>
                    <InputOTPGroup>
                      {[0, 1, 2, 3, 4, 5].map((i) => (
                        <InputOTPSlot key={i} index={i} className="h-12 w-12 text-pearl" />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                </div>
                <PrimaryButton busy={busy} label="Verify" />
                <button
                  type="button"
                  onClick={() => setOtpStage("email")}
                  className="w-full text-[11px] uppercase tracking-[0.2em] text-mist hover:text-pearl"
                >
                  ← Use a different email
                </button>
              </form>
            )}
          </>
        )}

        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-[10px] uppercase tracking-[0.3em] text-mist">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <button
          disabled={busy}
          onClick={signInGoogle}
          className="flex w-full items-center justify-center gap-3 rounded-full bg-pearl px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-onyx disabled:opacity-60"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24">
            <path fill="#EA4335" d="M12 10v4h5.6c-.3 1.6-2 4.6-5.6 4.6-3.4 0-6.1-2.8-6.1-6.2S8.6 6.2 12 6.2c1.9 0 3.2.8 4 1.5l2.7-2.6C16.9 3.6 14.7 2.6 12 2.6 6.8 2.6 2.6 6.8 2.6 12s4.2 9.4 9.4 9.4c5.4 0 9-3.8 9-9.1 0-.6-.1-1.1-.2-1.5H12z" />
          </svg>
          Continue with Google
        </button>

        <p className="pt-2 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          Iman · Respect · Workrate
        </p>
      </div>
    </div>
  );
}

function Field({
  type = "text",
  placeholder,
  value,
  onChange,
}: {
  type?: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type={type}
      required
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
    />
  );
}

function PrimaryButton({ busy, label }: { busy: boolean; label: string }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {label}
    </button>
  );
}
