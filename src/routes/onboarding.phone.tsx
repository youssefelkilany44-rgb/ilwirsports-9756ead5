/**
 * Onboarding · Phone step (Step 6 of 6) — REQUIRED, collect-only.
 *
 * Phase H8: no paid OTP provider is wired. We validate the format (E.164,
 * default +60 Malaysia) and write profiles.phone. profiles.phone_verified_at
 * is intentionally left NULL — verification will be turned on later via the
 * `sendPhoneOtp`/`verifyPhoneOtp` stubs in `src/lib/phone-otp.functions.ts`
 * without changing this UI flow.
 *
 * Phone is NOT a login credential. Login stays Email + Google + Apple.
 *
 * Skip → "add before your first session": tracked via localStorage, and the
 * session-join gate enforces it for sessions that require WhatsApp/AI
 * confirmation. The owner can flip the requirement flag in
 * `PHONE_REQUIRED_AT_ONBOARDING` below.
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { Loader2, ShieldCheck, Phone as PhoneIcon, ChevronRight, Sparkles, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { isSafeInternalPath } from "@/lib/redirect-allowlist";
import { track } from "@/lib/analytics";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";


/** Single config flag — flip to false to make the step skippable everywhere. */
export const PHONE_REQUIRED_AT_ONBOARDING = true;

const searchSchema = z.object({ next: z.string().optional() }).partial();

export const Route = createFileRoute("/onboarding/phone")({
  ssr: false,
  validateSearch: (s) => searchSchema.parse(s),
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/login" });
    return { user: data.user };
  },
  head: () => ({
    meta: [
      { title: "Add your number · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: PhoneOnboardingPage,
});

const SKIP_KEY = "ilwir:phone-skipped";

/**
 * Canonical normalizer is `normalizeToE164` from src/lib/phone-e164.ts —
 * same code path the Bland call pipeline uses, so what you see here is
 * exactly what will/won't dial.
 */


function PhoneOnboardingPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const next = useMemo(() => {
    const n = search.next?.trim();
    return n && isSafeInternalPath(n) ? n : "/";
  }, [search.next]);

  const [phoneRaw, setPhoneRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [hydrating, setHydrating] = useState(true);

  // Live E.164 validation — same normalizer as the Bland call pipeline.
  const validation = useMemo(() => {
    if (!phoneRaw.trim()) return { state: "empty" as const };
    const r = normalizeToE164(phoneRaw);
    if (r.ok) return { state: "valid" as const, e164: r.e164 };
    return { state: "invalid" as const, message: describeNormalizeError(r) };
  }, [phoneRaw]);


  // If a number is already saved, skip straight through.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) { setHydrating(false); return; }
      // Phone column is revoked from anon/authenticated on `profiles`; use RPC.
      const { data: rpc } = await supabase.rpc("get_my_phone");
      const prof = Array.isArray(rpc) ? (rpc[0] as any) : (rpc as any);
      if (cancelled) return;
      if (prof?.phone) {
        navigate({ to: next as never, replace: true });
        return;
      }

      setHydrating(false);
    })();
    return () => { cancelled = true; };
  }, [navigate, next]);

  const save = async () => {
    setErr(null);
    if (validation.state !== "valid") {
      setErr(
        validation.state === "empty"
          ? "Enter your number first."
          : `${validation.message} Try +60 12 345 6789.`,
      );
      return;
    }
    const e164 = validation.e164;

    setBusy(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      const uid = u.user?.id;
      if (!uid) throw new Error("Lost session — please sign in again.");
      const { error } = await supabase
        .from("profiles")
        // phone_verified_at stays NULL — verification is wired later.
        .update({ phone: e164, phone_verified_at: null })
        .eq("id", uid);
      if (error) throw error;
      try { localStorage.removeItem(SKIP_KEY); } catch {}
      track("onboarding_phone_saved" as any, { country: e164.slice(0, 3) });
      toast.success("Number saved. Bismillah — see you on the pitch.");
      navigate({ to: next as never, replace: true });
    } catch (e: any) {
      const msg = e?.message || "Couldn't save. Try again.";
      setErr(msg);
      track("onboarding_phone_error" as any, { code: e?.code ?? null });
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

  if (hydrating) {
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
        {/* Progress */}
        <div className="flex items-center gap-1.5" aria-label="Onboarding progress">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <span
              key={n}
              className={`h-1 flex-1 rounded-full ${n <= 6 ? "bg-emerald-400/80" : "bg-white/10"}`}
            />
          ))}
        </div>

        <header className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-300/70">
            {PHONE_REQUIRED_AT_ONBOARDING ? "Required" : "Optional"} · Step 6 of 6
          </p>
          <h1 className="font-display text-3xl font-black leading-tight">
            Add your number
          </h1>
          <p className="text-sm text-mist">
            Your number is how your <span className="text-pearl">squad and ILWIR</span> reach you
            for matches — so you never miss a game or play short.
          </p>
          <p className="flex items-start gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3 text-xs text-emerald-100/80">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <span>
              Only your captain and ILWIR see it. Never shared. Iman, Ikhlās, Respect.
            </span>
          </p>
          <p className="flex items-start gap-2 rounded-xl border border-amber-400/15 bg-amber-400/5 p-3 text-xs text-amber-100/80">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              Players in your area just joined this week — finish setup and you're in.
            </span>
          </p>
        </header>

        <section className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wider text-mist">
              Mobile number
            </span>
            <div
              className={`mt-2 flex items-center gap-2 rounded-xl border bg-background px-3 transition-colors ${
                validation.state === "invalid"
                  ? "border-rose-500/40"
                  : validation.state === "valid"
                    ? "border-emerald-500/40"
                    : "border-white/10"
              }`}
            >
              <PhoneIcon className="h-4 w-4 text-emerald-300/70" />
              <Input
                inputMode="tel"
                autoComplete="tel"
                placeholder="+60 12 345 6789"
                className="border-0 bg-transparent shadow-none focus-visible:ring-0"
                value={phoneRaw}
                onChange={(e) => { setPhoneRaw(e.target.value); setErr(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
                aria-invalid={validation.state === "invalid" || !!err}
                aria-describedby={
                  validation.state === "invalid"
                    ? "phone-live"
                    : err
                      ? "phone-err"
                      : validation.state === "valid"
                        ? "phone-live"
                        : undefined
                }
              />
              {validation.state === "valid" && (
                <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
              )}
            </div>
            <span className="mt-1 block text-[11px] text-mist/70">
              Default country: Malaysia (+60). Use full international format for others.
            </span>
            {validation.state === "valid" && (
              <p id="phone-live" className="mt-1 text-[11px] text-emerald-300">
                Will dial as <span className="font-mono">{validation.e164}</span>
              </p>
            )}
            {validation.state === "invalid" && (
              <p id="phone-live" role="alert" className="mt-1 text-[11px] text-rose-300">
                {validation.message} — try <span className="font-mono">+60 12 345 6789</span>
              </p>
            )}
          </label>
          {err && (
            <p id="phone-err" role="alert" className="text-xs text-rose-300">{err}</p>
          )}
          <Button
            className="w-full"
            onClick={save}
            disabled={busy || validation.state !== "valid"}
          >
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save number
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>

          <button
            type="button"
            onClick={skip}
            className="w-full text-center text-xs text-mist underline-offset-4 hover:underline"
          >
            Skip for now — add before your first session
          </button>
          <p className="text-center text-[10px] text-mist/60">
            We'll verify by SMS later — no code is sent right now.
          </p>
        </section>

        <p className="text-center text-[11px] text-mist/60">
          No ego, just ILWIR. — Iman · Leadership · Workrate · Ikhlās · Respect
        </p>
      </main>
    </div>
  );
}
