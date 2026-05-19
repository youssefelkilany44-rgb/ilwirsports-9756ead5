import { useEffect, useState } from "react";
import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Monitor, Smartphone, LogOut, ShieldAlert, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/settings/account/sessions")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Sessions · Settings — ILWIR" }] }),
  component: SessionsPage,
});

function parseUA(ua: string): { device: string; icon: "mobile" | "desktop" } {
  if (/iPhone|iPad|Android/i.test(ua)) {
    const m = ua.match(/iPhone|iPad|Android/i);
    return { device: m?.[0] ?? "Mobile", icon: "mobile" };
  }
  if (/Mac/i.test(ua)) return { device: "Mac", icon: "desktop" };
  if (/Windows/i.test(ua)) return { device: "Windows", icon: "desktop" };
  if (/Linux/i.test(ua)) return { device: "Linux", icon: "desktop" };
  return { device: "Browser", icon: "desktop" };
}

function SessionsPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [info, setInfo] = useState<{
    device: string;
    icon: "mobile" | "desktop";
    signedInAt: string | null;
    email: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
      const parsed = parseUA(ua);
      const issuedAt = data.session?.expires_at
        ? new Date((data.session.expires_at - 3600) * 1000).toLocaleString()
        : null;
      setInfo({
        device: parsed.device,
        icon: parsed.icon,
        signedInAt: issuedAt,
        email: data.session?.user.email ?? null,
      });
    })();
  }, []);

  async function signOutEverywhere() {
    setBusy(true);
    const { error } = await supabase.auth.signOut({ scope: "global" });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Signed out everywhere.");
    navigate({ to: "/login" });
  }

  const Icon = info?.icon === "mobile" ? Smartphone : Monitor;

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
          <h1 className="font-display text-2xl font-bold text-pearl">Login sessions</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 space-y-4 px-5">
        {info && (
          <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-5">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-400/15 text-emerald-200">
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-300">
                  This device
                </p>
                <p className="truncate font-display text-base text-pearl">{info.device}</p>
                <p className="truncate text-[12px] text-mist">{info.email}</p>
                {info.signedInAt && (
                  <p className="mt-1 text-[11px] text-mist">Signed in {info.signedInAt}</p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-border bg-card/50 p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
            <div>
              <p className="font-display text-sm text-pearl">Other devices</p>
              <p className="mt-1 text-[12px] text-mist">
                For your safety, ILWIR doesn't list other active sessions in the browser. If you
                lost a device or suspect access, sign out everywhere — you'll be the only one signed
                in afterward.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={signOutEverywhere}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-rose-500/30 bg-rose-500/5 px-6 py-3 text-sm font-bold uppercase tracking-[0.2em] text-rose-300 transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            {busy ? "Signing out…" : "Sign out everywhere"}
          </button>
        </div>
      </main>
    </div>
  );
}
