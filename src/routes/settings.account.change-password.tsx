import { useState, useMemo } from "react";
import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/settings/account/change-password")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Change password · Settings — ILWIR" }] }),
  component: ChangePasswordPage,
});

function strengthScore(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string; tone: string } {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  const score = Math.min(s, 4) as 0 | 1 | 2 | 3 | 4;
  const labels = ["Too short", "Weak", "Okay", "Strong", "Elite"];
  const tones = [
    "bg-rose-500/40",
    "bg-rose-500/60",
    "bg-amber-400/70",
    "bg-emerald-400/70",
    "bg-emerald-400",
  ];
  return { score, label: labels[score], tone: tones[score] };
}

function ChangePasswordPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNext, setShowNext] = useState(false);
  const [busy, setBusy] = useState(false);
  const strength = useMemo(() => strengthScore(next), [next]);
  const matches = next.length > 0 && next === confirm;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (strength.score < 2) {
      toast.error("Choose a stronger password — at least 8 chars with mixed case.");
      return;
    }
    if (!matches) {
      toast.error("Passwords don't match.");
      return;
    }
    setBusy(true);
    const { data: sess } = await supabase.auth.getSession();
    const email = sess.session?.user.email;
    if (!email) {
      setBusy(false);
      toast.error("Session expired — please sign in again.");
      return;
    }
    // Re-verify current password
    const reauth = await supabase.auth.signInWithPassword({ email, password: current });
    if (reauth.error) {
      setBusy(false);
      toast.error("Current password is incorrect.");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Password updated.");
    navigate({ to: "/settings/account" });
  }

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings/account"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Security
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Change password</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 px-5">
        <form
          onSubmit={submit}
          className="space-y-4 rounded-2xl border border-border bg-card/50 p-5 backdrop-blur"
        >
          <Field
            label="Current password"
            value={current}
            onChange={setCurrent}
            show={showCurrent}
            onToggle={() => setShowCurrent((v) => !v)}
            autoComplete="current-password"
          />
          <div>
            <Field
              label="New password"
              value={next}
              onChange={setNext}
              show={showNext}
              onToggle={() => setShowNext((v) => !v)}
              autoComplete="new-password"
            />
            <div className="mt-2 flex items-center gap-2">
              <div className="grid h-1.5 flex-1 grid-cols-4 gap-1">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className={`h-full rounded-full transition ${
                      i < strength.score ? strength.tone : "bg-border"
                    }`}
                  />
                ))}
              </div>
              <span className="w-16 text-right text-[10px] uppercase tracking-[0.2em] text-mist">
                {next ? strength.label : ""}
              </span>
            </div>
          </div>
          <Field
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            show={showNext}
            onToggle={() => setShowNext((v) => !v)}
            autoComplete="new-password"
            error={confirm.length > 0 && !matches ? "Doesn't match" : undefined}
          />
          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-emerald-100 transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            {busy ? "Updating…" : "Update password"}
          </button>
          <p className="flex items-center gap-2 text-[11px] text-mist">
            <KeyRound className="h-3 w-3" />
            You'll stay signed in on this device.
          </p>
        </form>
      </main>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  show,
  onToggle,
  autoComplete,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  autoComplete: string;
  error?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] uppercase tracking-[0.2em] text-mist">{label}</span>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          className="w-full rounded-lg border border-border bg-background/60 px-3 py-2.5 pr-10 text-sm text-pearl outline-none focus:border-emerald-400/40"
        />
        <button
          type="button"
          onClick={onToggle}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-2 grid place-items-center text-mist hover:text-pearl"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {error && <span className="mt-1 block text-[11px] text-rose-300">{error}</span>}
    </label>
  );
}
