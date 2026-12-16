import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, ChevronRight, Check, Database, Download, Eye, FileJson, Loader2, Lock, ShieldAlert, Trash2, UserX, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { SettingsGroup } from "@/components/settings/SettingsPrimitives";
import { useI18n } from "@/lib/i18n";
import { exportMyData, getDeletionStatus } from "@/lib/account.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { signOutEverywhere } from "@/lib/sign-out";
import { LogOut } from "lucide-react";

export const Route = createFileRoute("/settings/data")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Data & Security · Settings — ILWIR" }] }),
  component: DataSettingsPage,
});

type Snapshot = {
  visibility: string;
  online: string;
  deletion: { requested: boolean; daysRemaining?: number };
  lastExportAt: string | null;
};

const VISIBILITY_LABELS: Record<string, string> = {
  public: "Public",
  friends: "Friends only",
  private: "Private",
};
const ONLINE_LABELS: Record<string, string> = {
  everyone: "Everyone",
  friends: "Friends only",
  nobody: "Hidden",
};

function DataSettingsPage() {
  const { t, dir } = useI18n();
  const exportFn = useServerFn(exportMyData);
  const getStatus = useServerFn(getDeletionStatus);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const uid = getClientUserId();
      if (!uid) return;

      const [prefRes, statusRes] = await Promise.all([
        supabase
          .from("profiles_private")
          .select("session_visibility, online_status_visibility")
          .eq("id", uid)
          .maybeSingle(),
        getStatus().catch(() => ({ requested: false }) as any),
      ]);

      if (cancelled) return;
      const p = (prefRes.data ?? {}) as Record<string, unknown>;
      const lastExport =
        typeof window !== "undefined"
          ? window.localStorage.getItem(`ilwir.lastExport.${uid}`)
          : null;
      setSnap({
        visibility: (p.session_visibility as string) ?? "public",
        online: (p.online_status_visibility as string) ?? "everyone",
        deletion: statusRes?.requested
          ? { requested: true, daysRemaining: statusRes.days_remaining }
          : { requested: false },
        lastExportAt: lastExport,
      });
    })();

    const channel = supabase
      .channel("settings-data-snap")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles_private" },
        async () => {
          if (cancelled) return;
          const uid = getClientUserId();
          if (!uid) return;
          const { data } = await supabase
            .from("profiles_private")
            .select("session_visibility, online_status_visibility")
            .eq("id", uid)
            .maybeSingle();
          if (cancelled) return;
          const p = (data ?? {}) as Record<string, unknown>;
          setSnap((prev) =>
            prev
              ? {
                  ...prev,
                  visibility: (p.session_visibility as string) ?? prev.visibility,
                  online: (p.online_status_visibility as string) ?? prev.online,
                }
              : prev,
          );
        },
      );
    safeSubscribe(channel);

    return () => {
      cancelled = true;
      void safeRemoveChannel(channel);
    };
  }, [getStatus]);

  async function runExport() {
    setExporting(true);
    try {
      const data = await exportFn();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ilwir-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const uid = getClientUserId();
      const ts = new Date().toISOString();
      if (uid && typeof window !== "undefined") {
        window.localStorage.setItem(`ilwir.lastExport.${uid}`, ts);
      }
      setSnap((prev) => (prev ? { ...prev, lastExportAt: ts } : prev));
      toast.success("Export ready — downloaded.");
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't generate export.");
    } finally {
      setExporting(false);
    }
  }

  const tracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";
  const loading = !snap;
  const lastExportLabel = snap?.lastExportAt ? relativeTime(snap.lastExportAt) : "Never";

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%), radial-gradient(40% 30% at 80% 10%, oklch(0.62 0.18 25 / 0.14), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/profile" />
        <div className="min-w-0 flex-1">
          <p className={`text-[10px] font-semibold uppercase ${tracking} text-emerald-glow`}>
            {t("settings.eyebrow.vault")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            {t("settings.section.data")}
          </h1>
          <p className="mt-0.5 text-[11px] text-mist">
            Own your data. Export, control visibility, or remove it — secure and instant.
          </p>
        </div>
        {!loading && (
          <motion.span
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
          >
            <Check className="h-2.5 w-2.5" /> Synced
          </motion.span>
        )}
      </header>

      {/* Pending deletion banner */}
      <AnimatePresence>
        {snap?.deletion.requested && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ type: "spring", stiffness: 280, damping: 24 }}
            className="relative z-10 mx-5 mt-4 overflow-hidden rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 backdrop-blur-xl"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-rose-200">Account deletion scheduled</p>
                <p className="mt-0.5 text-[11px] text-rose-200/80">
                  {snap.deletion.daysRemaining ?? 0} day
                  {snap.deletion.daysRemaining === 1 ? "" : "s"} remaining in the recovery window.
                  Sign in or visit the delete page to cancel.
                </p>
              </div>
              <Link
                to={"/settings/data/delete" as any}
                className="shrink-0 rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-rose-100 hover:bg-rose-500/20"
              >
                Review
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="relative z-10 mt-4 space-y-4 px-5">
        {/* Quick action: Export */}
        <motion.button
          type="button"
          onClick={runExport}
          disabled={exporting}
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.99 }}
          transition={{ type: "spring", stiffness: 320, damping: 22 }}
          className="group relative block w-full overflow-hidden rounded-2xl border border-emerald-glow/30 bg-card/40 p-4 text-left backdrop-blur-xl transition hover:border-emerald-glow/60 hover:shadow-[0_0_30px_-8px_var(--emerald-glow)] disabled:opacity-70"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-emerald-glow/10 blur-3xl transition group-hover:bg-emerald-glow/20"
          />
          <div className="relative flex items-center gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow shadow-[0_0_18px_-6px_var(--emerald-glow)]">
              <AnimatePresence mode="wait">
                {exporting ? (
                  <motion.span
                    key="l"
                    initial={{ opacity: 0, rotate: -90 }}
                    animate={{ opacity: 1, rotate: 0 }}
                    exit={{ opacity: 0 }}
                  >
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="d"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                  >
                    <FileJson className="h-5 w-5" />
                  </motion.span>
                )}
              </AnimatePresence>
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="font-display text-sm font-bold text-pearl">Export my data</p>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-glow/30 bg-emerald-glow/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                  <DiamondIcon className="h-2.5 w-2.5" />
                  JSON
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-mist">
                Profile, chats, sessions, purchases, and settings — bundled and downloaded securely.
              </p>
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                Last export · {lastExportLabel}
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-emerald-glow transition group-hover:translate-x-0.5 rtl:rotate-180" />
          </div>
        </motion.button>

        <SettingsGroup title="Your data" icon={Database}>
          <DataRow
            icon={Download}
            label="Export my data"
            hint="Generate a secure JSON archive — downloaded instantly."
            to="/settings/data/export"
            badge={loading ? undefined : snap.lastExportAt ? lastExportLabel : "Ready"}
            loading={loading}
          />
          <DataRow
            icon={Trash2}
            label="Delete specific data"
            hint="Remove chats, history, cache, or uploads — multi-select supported."
            to="/settings/data/delete"
            badge="Manage"
            loading={loading}
          />
        </SettingsGroup>

        <SettingsGroup title="Privacy controls" icon={Lock}>
          <DataRow
            icon={Eye}
            label="Session visibility"
            hint="Default audience for sessions you create."
            to="/settings/privacy/visibility"
            badge={loading ? undefined : (VISIBILITY_LABELS[snap.visibility] ?? snap.visibility)}
            loading={loading}
          />
          <DataRow
            icon={Lock}
            label="Privacy & permissions"
            hint="Online status, invites, blocks, and report history."
            to="/settings/privacy"
            badge={loading ? undefined : (ONLINE_LABELS[snap.online] ?? snap.online)}
            tone={snap?.online === "nobody" ? "amber" : "emerald"}
            loading={loading}
          />
        </SettingsGroup>

        <SettingsGroup title="Danger zone" icon={ShieldAlert}>
          <DataRow
            icon={UserX}
            label="Delete account"
            hint="Multi-step confirmation · 30-day recovery window · removes all data."
            to="/settings/data/delete"
            badge={
              loading
                ? undefined
                : snap.deletion.requested
                  ? `${snap.deletion.daysRemaining ?? 0}d left`
                  : "Permanent"
            }
            tone="rose"
            loading={loading}
          />
        </SettingsGroup>

        {/* Danger CTA */}
        <Link to={"/settings/data/delete" as any} className="group mt-2 block">
          <motion.div
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.99 }}
            transition={{ type: "spring", stiffness: 320, damping: 22 }}
            className="relative flex items-center justify-center gap-2 overflow-hidden rounded-full border border-rose-500/40 bg-rose-500/10 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-rose-200 backdrop-blur-xl transition hover:border-rose-400/60 hover:bg-rose-500/20 hover:shadow-[0_0_30px_-8px_oklch(0.62_0.22_25)]"
          >
            <UserX className="h-4 w-4" />
            {t("settings.row.deleteAccount")}
            <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5 rtl:rotate-180" />
          </motion.div>
        </Link>

        <SignOutRow />
      </main>
    </div>
  );
}

function DataRow({
  icon: Icon,
  label,
  hint,
  to,
  badge,
  tone = "emerald",
  loading,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  to: string;
  badge?: string;
  tone?: "emerald" | "amber" | "rose";
  loading?: boolean;
}) {
  const toneClasses =
    tone === "rose"
      ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
      : tone === "amber"
        ? "border-gold/30 bg-gold/10 text-gold"
        : "border-emerald-glow/30 bg-emerald-glow/10 text-emerald-glow";
  const iconHover =
    tone === "rose"
      ? "group-hover:border-rose-400/50 group-hover:bg-rose-500/10 group-hover:shadow-[0_0_18px_-6px_oklch(0.62_0.22_25)]"
      : "group-hover:border-emerald-glow/40 group-hover:bg-emerald-glow/10 group-hover:shadow-[0_0_18px_-6px_var(--emerald-glow)]";
  const iconColor = tone === "rose" ? "text-rose-300" : "text-emerald-glow";
  const indicator = tone === "rose" ? "bg-rose-400" : "bg-emerald-glow";

  return (
    <Link
      to={to}
      search={true}
      params={true}
      className="group relative block focus:outline-none"
      aria-label={label}
    >
      <motion.div
        whileHover={{ x: 2 }}
        whileTap={{ scale: 0.995 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
        className="relative flex items-center justify-between gap-3 px-5 py-3.5 transition-colors group-hover:bg-card/40"
      >
        <span
          aria-hidden
          className={`pointer-events-none absolute inset-y-2 left-0 w-[3px] origin-left scale-y-0 rounded-full transition-transform duration-300 group-hover:scale-y-100 ${indicator}`}
        />

        <span className="flex min-w-0 items-start gap-3">
          <motion.span
            whileHover={{ scale: 1.08, rotate: -3 }}
            transition={{ type: "spring", stiffness: 320, damping: 18 }}
            className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl border border-border bg-onyx/40 transition ${iconHover}`}
          >
            <Icon className={`h-3.5 w-3.5 ${iconColor}`} />
          </motion.span>
          <span className="min-w-0">
            <span className="block truncate text-sm text-pearl">{label}</span>
            {hint && (
              <span className="mt-0.5 block text-[11px] leading-snug text-mist">{hint}</span>
            )}
          </span>
        </span>

        <span className="flex items-center gap-2">
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.span
                key="loading"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-onyx/40 px-2 py-0.5 text-[9px] uppercase tracking-[0.18em] text-mist"
              >
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
              </motion.span>
            ) : badge ? (
              <motion.span
                key={badge}
                initial={{ opacity: 0, y: -2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ type: "spring", stiffness: 320, damping: 18 }}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] ${toneClasses}`}
              >
                {badge}
              </motion.span>
            ) : null}
          </AnimatePresence>
          <ChevronRight className="h-4 w-4 text-mist transition-colors group-hover:text-pearl rtl:rotate-180" />
        </span>
      </motion.div>
    </Link>
  );
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "Recently";
  const diff = Date.now() - then;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

/* -------------------------------- Sign out -------------------------------- */

function SignOutRow() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <section className="mt-4 rounded-3xl border border-rose-400/25 bg-rose-400/5 p-4">
      <h2 className="font-display text-[11px] font-bold uppercase tracking-[0.22em] text-rose-300">
        Sign out
      </h2>
      <p className="mt-1 text-xs text-mist">
        Ends this session on this device and clears what it was showing. Nothing is deleted from
        your account.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await signOutEverywhere(queryClient);
          navigate({ to: "/" });
        }}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-rose-400/40 bg-rose-400/10 px-4 text-sm font-semibold text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-60"
      >
        <LogOut className="h-4 w-4" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </section>
  );
}
