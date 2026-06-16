import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Ban,
  Eye,
  Wifi,
  UserPlus,
  FileWarning,
  ShieldAlert,
  ChevronRight,
  Loader2,
  Check,
  Radar,
  type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { SettingsGroup } from "@/components/settings/SettingsPrimitives";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/settings/privacy")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Privacy & Safety · Settings — ILWIR" }] }),
  component: PrivacySettingsPage });

type Snapshot = {
  blockedCount: number;
  visibility: string;
  online: string;
  invites: string;
  reportsCount: number;
  reportsOpen: number;
};

const VISIBILITY_LABELS: Record<string, string> = {
  public: "Public",
  friends: "Friends only",
  private: "Private" };
const ONLINE_LABELS: Record<string, string> = {
  everyone: "Everyone",
  friends: "Friends only",
  nobody: "Hidden" };
const INVITE_LABELS: Record<string, string> = {
  open: "Anyone",
  friends: "Friends",
  clubs: "Clubs",
  none: "Nobody" };

function PrivacySettingsPage() {
  const { t, dir } = useI18n();
  const [snap, setSnap] = useState<Snapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const uid = getClientUserId();
      if (!uid) return;

      const [prefRes, blockedRes, reportsRes, openReportsRes] = await Promise.all([
        supabase
          .from("profiles_private")
          .select("session_visibility, online_status_visibility, invite_permission")
          .eq("id", uid)
          .maybeSingle(),
        supabase
          .from("user_blocks")
          .select("blocked_id", { count: "exact", head: true })
          .eq("blocker_id", uid),
        supabase
          .from("reports")
          .select("id", { count: "exact", head: true })
          .eq("reporter_id", uid),
        supabase
          .from("reports")
          .select("id", { count: "exact", head: true })
          .eq("reporter_id", uid)
          .in("status", ["open", "reviewing"]),
      ]);

      if (cancelled) return;
      const p = (prefRes.data ?? {}) as Record<string, unknown>;
      setSnap({
        blockedCount: blockedRes.count ?? 0,
        visibility: (p.session_visibility as string) ?? "public",
        online: (p.online_status_visibility as string) ?? "everyone",
        invites: (p.invite_permission as string) ?? "open",
        reportsCount: reportsRes.count ?? 0,
        reportsOpen: openReportsRes.count ?? 0 });
    })();

    // Realtime: refresh on block/report change
    const channel = supabase
      .channel("settings-privacy-snap")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "user_blocks" },
        () => {
          if (!cancelled) void reload();
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles_private" },
        () => {
          if (!cancelled) void reload();
        },
      );
    safeSubscribe(channel);

    async function reload() {
      const uid = getClientUserId();
      if (!uid) return;
      const [prefRes, blockedRes] = await Promise.all([
        supabase
          .from("profiles_private")
          .select("session_visibility, online_status_visibility, invite_permission")
          .eq("id", uid)
          .maybeSingle(),
        supabase
          .from("user_blocks")
          .select("blocked_id", { count: "exact", head: true })
          .eq("blocker_id", uid),
      ]);
      if (cancelled) return;
      const p = (prefRes.data ?? {}) as Record<string, unknown>;
      setSnap((prev) =>
        prev
          ? {
              ...prev,
              visibility: (p.session_visibility as string) ?? prev.visibility,
              online: (p.online_status_visibility as string) ?? prev.online,
              invites: (p.invite_permission as string) ?? prev.invites,
              blockedCount: blockedRes.count ?? prev.blockedCount }
          : prev,
      );
    }

    return () => {
      cancelled = true;
      void safeRemoveChannel(channel);
    };
  }, []);

  const tracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";
  const loading = !snap;

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%), radial-gradient(40% 30% at 80% 10%, oklch(0.78 0.14 85 / 0.14), transparent 70%)" }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist backdrop-blur-xl transition hover:text-pearl hover:border-emerald-glow/40"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className={`text-[10px] font-semibold uppercase ${tracking} text-emerald-glow`}>
            {t("settings.eyebrow.safety")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            {t("settings.section.privacy")}
          </h1>
          <p className="mt-0.5 text-[11px] text-mist">
            Control who sees you, who can reach you, and how reports are handled — realtime.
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

      <main className="relative z-10 px-5 space-y-4 mt-2">
        <SettingsGroup title="People" icon={Ban}>
          <PrivacyRow
            icon={Ban}
            label="Blocked users"
            hint="Block/unblock instantly — removes chats, invites, and mentions."
            to="/settings/privacy/blocked"
            badge={
              loading
                ? undefined
                : snap.blockedCount > 0
                  ? `${snap.blockedCount} blocked`
                  : "None"
            }
            tone={snap && snap.blockedCount > 0 ? "amber" : "emerald"}
            loading={loading}
          />
          <PrivacyRow
            icon={UserPlus}
            label="Invite permissions"
            hint="Who can invite you to sessions and chats."
            to="/settings/privacy/invites"
            badge={loading ? undefined : INVITE_LABELS[snap.invites] ?? snap.invites}
            loading={loading}
          />
        </SettingsGroup>

        <SettingsGroup title="Visibility" icon={Eye}>
          <PrivacyRow
            icon={Eye}
            label="Session visibility"
            hint="Default audience for sessions you create — synced to discovery instantly."
            to="/settings/privacy/visibility"
            badge={loading ? undefined : VISIBILITY_LABELS[snap.visibility] ?? snap.visibility}
            loading={loading}
          />
          <PrivacyRow
            icon={Wifi}
            label="Online status"
            hint="Show or hide your activity across chats and profile."
            to="/settings/privacy/online"
            badge={loading ? undefined : ONLINE_LABELS[snap.online] ?? snap.online}
            tone={snap?.online === "nobody" ? "amber" : "emerald"}
            loading={loading}
          />
          <PrivacyRow
            icon={Radar}
            label="Reputation radar"
            hint="Show your athletic reputation hexagon on your public profile."
            to="/settings/privacy/reputation"
            loading={loading}
          />
        </SettingsGroup>

        <SettingsGroup title="Reports & safety" icon={ShieldAlert}>
          <PrivacyRow
            icon={FileWarning}
            label="Report history"
            hint="Track submitted reports and admin responses."
            to="/my-reports"
            badge={
              loading
                ? undefined
                : snap.reportsCount === 0
                  ? "None"
                  : snap.reportsOpen > 0
                    ? `${snap.reportsOpen} open`
                    : `${snap.reportsCount} closed`
            }
            tone={snap && snap.reportsOpen > 0 ? "amber" : "emerald"}
            loading={loading}
          />
          <PrivacyRow
            icon={ShieldAlert}
            label="Safety & community guidelines"
            hint="Content filters, anti-spam, and harassment protections."
            to="/guidelines"
            badge="Read"
            loading={loading}
          />
        </SettingsGroup>
      </main>
    </div>
  );
}

function PrivacyRow({
  icon: Icon,
  label,
  hint,
  to,
  badge,
  tone = "emerald",
  loading }: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  to: string;
  badge?: string;
  tone?: "emerald" | "amber";
  loading?: boolean;
}) {
  const toneClasses =
    tone === "amber"
      ? "border-gold/30 bg-gold/10 text-gold"
      : "border-emerald-glow/30 bg-emerald-glow/10 text-emerald-glow";

  return (
    <Link
      to={to}
      className="group relative block focus:outline-none"
      aria-label={label}
    >
      <motion.div
        whileHover={{ x: 2 }}
        whileTap={{ scale: 0.995 }}
        transition={{ type: "spring", stiffness: 320, damping: 22 }}
        className="relative flex items-center justify-between gap-3 px-5 py-3.5 transition-colors group-hover:bg-card/40"
      >
        {/* Hover indicator */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-2 left-0 w-[3px] origin-left scale-y-0 rounded-full bg-emerald-glow transition-transform duration-300 group-hover:scale-y-100"
        />

        <span className="flex min-w-0 items-start gap-3">
          <motion.span
            whileHover={{ scale: 1.08, rotate: -3 }}
            transition={{ type: "spring", stiffness: 320, damping: 18 }}
            className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl border border-border bg-onyx/40 transition group-hover:border-emerald-glow/40 group-hover:bg-emerald-glow/10 group-hover:shadow-[0_0_18px_-6px_var(--emerald-glow)]"
          >
            <Icon className="h-3.5 w-3.5 text-emerald-glow" />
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
