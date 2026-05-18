import { createFileRoute, Link, useNavigate, redirect } from "@tanstack/react-router";
import { ArrowLeft, LogOut, ShieldCheck, FileText, Bell, Sparkles, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import { MotionPreferenceSettings } from "@/components/settings/MotionPreferenceSettings";
import { ThemeSettings } from "@/components/settings/ThemeSettings";
import { HapticsSettings } from "@/components/settings/HapticsSettings";

export const Route = createFileRoute("/settings")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Settings — ILWIR" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      toast.success("Signed out");
    } catch {
      // Expired/missing session – proceed to /login silently.
    }
    navigate({ to: "/login" });
  };

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      {/* ambient glow */}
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
          to="/profile"
          aria-label="Back to profile"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Account
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Settings</h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        {/* Account card */}
        <section className="mt-5 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
          <header className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-gold" />
            <h2 className="font-display text-sm font-bold text-pearl">Account</h2>
          </header>
          <p className="mt-2 truncate text-[12px] text-mist">
            Signed in as <span className="text-pearl">{user?.email ?? "—"}</span>
          </p>
        </section>

        {/* Appearance / day mode */}
        <ThemeSettings />

        {/* Motion preference */}
        <MotionPreferenceSettings />

        {/* Haptics */}
        <HapticsSettings />

        {/* Notifications hint — full controls live on Profile */}
        <Link
          to="/profile"
          className="mt-4 flex items-center justify-between gap-3 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl transition hover:border-emerald-core/40"
        >
          <span className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-emerald-glow" />
            <span>
              <span className="block font-display text-sm font-bold text-pearl">
                Reminders
              </span>
              <span className="block text-[11px] text-mist">
                Manage check-in & prayer nudges on your profile.
              </span>
            </span>
          </span>
          <ChevronRight className="h-4 w-4 text-mist" />
        </Link>

        {/* Legal */}
        <section className="mt-4 overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur-xl">
          <Link
            to="/privacy"
            className="flex items-center justify-between gap-3 border-b border-border px-5 py-4 transition hover:bg-card"
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-glow" />
              <span className="text-sm text-pearl">Privacy policy</span>
            </span>
            <ChevronRight className="h-4 w-4 text-mist" />
          </Link>
          <Link
            to="/terms"
            className="flex items-center justify-between gap-3 px-5 py-4 transition hover:bg-card"
          >
            <span className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-glow" />
              <span className="text-sm text-pearl">Terms of service</span>
            </span>
            <ChevronRight className="h-4 w-4 text-mist" />
          </Link>
        </section>

        {/* Sign out */}
        <button
          type="button"
          onClick={signOut}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/5 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-300 transition hover:bg-rose-500/10"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>

        <p className="mt-4 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          ILWIR · No Ego. Just ILWIR.
        </p>
      </main>
    </div>
  );
}
