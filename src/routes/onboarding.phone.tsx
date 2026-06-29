/**
 * REQUIRED phone collection step.
 *
 * Phone is NOT a login credential — it's a profile field captured after
 * onboarding so squad captains + ILWIR can reach the player about matches.
 * Verification uses Supabase Auth's phone-change OTP (Twilio under the hood
 * via Cloud → Auth → SMS providers) without making phone a sign-in method.
 *
 * Writes: profiles.phone, profiles.phone_verified_at on successful verify.
 * Trust copy + ILWIR 5-pillar tone live in the JSX below.
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { Loader2, ShieldCheck, Phone as PhoneIcon, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { isSafeInternalPath } from "@/lib/redirect-allowlist";
import { track } from "@/lib/analytics";

const searchSchema = z.object({
  next: z.string().optional(),
}).partial();

export const Route = createFileRoute("/onboarding/phone")({
  ssr: false,
  validateSearch: (s) => searchSchema.parse(s),
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/login" });
    return { user: data.user };
  },
  head: () => ({ meta: [{ title: "Add your number · ILWIR" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: PhoneOnboardingPage,
});

const SKIP_KEY = "ilwir:phone-skipped";

// Loose E.164. Default country code +60 is hinted in the placeholder.
function normalizePhone(raw: string): string | null {
  const trimmed = raw.replace(/[\s()-]/g, "");
  const e164 = /^\+[1-9]\d{6,14}$/;
  if (e164.test(trimmed)) return trimmed;
  // Bare digits → assume Malaysia default.
  if (/^0?\d{8,11}$/.test(trimmed)) {
    return "+60" + trimmed.replace(/^0/, "");
  }
  return null;
}

function PhoneOnboardingPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const next = useMemo(() => {
    const n = search.next?.trim();
    return n && isSafeInternalPath(n) ? n : "/";
  }, [search.next]);

  const [stage, setStage] = useState<"enter" | "verify">("enter");
  const [phoneRaw, setPhoneRaw] = useState("");
  const [phoneE164, setPhoneE164] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [alreadyVerified, setAlreadyVerified] = useState(false);

  // If the user already has a verified phone, bounce straight to next.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) return;
      const { data: prof } = await supabase
        .from("profiles")
        .select("phone, phone_verified_at")
        .eq("id", uid)
        .maybeSingle();
      if (cancelled) return;
      if (prof?.phone && prof.phone_verified_at) {
        setAlreadyVerified(true);
        navigate({ to: next as never, replace: true });
      }
    })();
    return () => { cancelled = true; };
  }, [navigate, next]);

  const sendOtp = async () => {
    setErr(null);
    const e164 = normalizePhone(phoneRaw);
    if (!e164) {
      setErr("Enter a valid number, e.g. +60 12 345 6789");
      return;
    }
    setBusy(true);
    try {
      // Attach phone to the existing auth user (does NOT change login method).
      const { error } = await supabase.auth.updateUser({ phone: e164 });
      if (error) throw error;
      setPhoneE164(e164);
      setStage("verify");
      track("onboarding_phone_otp_sent" as any, { country: e164.slice(0, 3) });
      toast.success("Code sent. Check your SMS.");
    } catch (e: any) {
      const msg = e?.message || "Could not send code. Try again.";
      setErr(msg);
      track("onboarding_phone_otp_error" as any, { stage: "send", code: e?.code ?? null });
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async () => {
    if (!phoneE164) return;
    setErr(null);
    if (!/^\d{4,8}$/.test(token.trim())) {
      setErr("Enter the 6-digit code from your SMS.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: phoneE164,
        token: token.trim(),
        type: "phone_change",
      });
      if (error) throw error;
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error("Lost session — please sign in again.");
      const { error: upErr } = await supabase
        .from("profiles")
        .update({ phone: phoneE164, phone_verified_at: new Date().toISOString() })
        .eq("id", uid);
      if (upErr) throw upErr;
      try { localStorage.removeItem(SKIP_KEY); } catch {}
      track("onboarding_phone_verified" as any, {});
      toast.success("Number verified. Bismillah.");
      navigate({ to: next as never, replace: true });
    } catch (e: any) {
      const msg = e?.message || "Verification failed. Request a new code.";
      setErr(msg);
      track("onboarding_phone_otp_error" as any, { stage: "verify", code: e?.code ?? null });
    } finally {
      setBusy(false);
    }
  };

  const skip = () => {
    try { localStorage.setItem(SKIP_KEY, String(Date.now())); } catch {}
    track("onboarding_phone_skipped" as any, {});
    toast("Add your number before joining your first session.", { duration: 4500 });
    navigate({ to: next as never, replace: true });
  };

  if (alreadyVerified) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background text-pearl">
        <Loader2 className="h-6 w-6 animate-spin opacity-60" />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-dvh flex-col bg-background text-pearl">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.35), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-5 py-10">
        <header className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-300/70">
            Required · Step 6 of 6
          </p>
          <h1 className="font-display text-3xl font-black leading-tight">
            Add your number
          </h1>
          <p className="text-sm text-mist">
            Your number is how your <span className="text-pearl">squad and ILWIR</span> reach
            you for matches — so you never miss a game or play short.
          </p>
          <p className="flex items-start gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3 text-xs text-emerald-100/80">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              Only your captain and ILWIR see it. Never shared. Verified once — Iman, Ikhlās,
              Respect.
            </span>
          </p>
        </header>

        {stage === "enter" ? (
          <section className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-mist">
                Mobile number
              </span>
              <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/10 bg-background px-3">
                <PhoneIcon className="h-4 w-4 text-emerald-300/70" />
                <Input
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+60 12 345 6789"
                  className="border-0 bg-transparent shadow-none focus-visible:ring-0"
                  value={phoneRaw}
                  onChange={(e) => { setPhoneRaw(e.target.value); setErr(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") void sendOtp(); }}
                  aria-invalid={!!err}
                  aria-describedby={err ? "phone-err" : undefined}
                />
              </div>
              <span className="mt-1 block text-[11px] text-mist/70">
                Default country: Malaysia (+60). Use full international format for others.
              </span>
            </label>
            {err && (
              <p id="phone-err" role="alert" className="text-xs text-rose-300">{err}</p>
            )}
            <Button
              className="w-full"
              onClick={sendOtp}
              disabled={busy || !phoneRaw.trim()}
            >
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Send verification code
              <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
            <button
              type="button"
              onClick={skip}
              className="w-full text-center text-xs text-mist underline-offset-4 hover:underline"
            >
              Skip for now — add before your first session
            </button>
          </section>
        ) : (
          <section className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
            <p className="text-sm text-pearl">
              We sent a 6-digit code to <span className="font-mono text-emerald-200">{phoneE164}</span>.
            </p>
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-wider text-mist">
                Verification code
              </span>
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={8}
                placeholder="123456"
                className="mt-2 text-center font-mono text-xl tracking-[0.4em]"
                value={token}
                onChange={(e) => { setToken(e.target.value.replace(/\D/g, "")); setErr(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") void verifyOtp(); }}
                aria-invalid={!!err}
                aria-describedby={err ? "otp-err" : undefined}
              />
            </label>
            {err && (
              <p id="otp-err" role="alert" className="text-xs text-rose-300">{err}</p>
            )}
            <Button className="w-full" onClick={verifyOtp} disabled={busy || token.length < 4}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              Verify &amp; save
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => { setStage("enter"); setToken(""); setErr(null); }}
                className="text-mist hover:text-pearl"
              >
                ← Change number
              </button>
              <button
                type="button"
                onClick={sendOtp}
                disabled={busy}
                className="text-emerald-300 hover:text-emerald-200 disabled:opacity-50"
              >
                Resend code
              </button>
            </div>
          </section>
        )}

        <p className="text-center text-[11px] text-mist/60">
          No ego, just ILWIR. — Iman · Leadership · Workrate · Ikhlās · Respect
        </p>
      </main>
    </div>
  );
}
