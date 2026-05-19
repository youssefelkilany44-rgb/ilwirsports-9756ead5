import { useEffect, useMemo, useState } from "react";
import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Moon,
  BellRing,
  VolumeX,
  AlarmClock,
  CalendarDays,
  CloudMoon,
  Sparkles,
  Sun,
  Check,
  Loader2,
  AlertTriangle,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { SettingsGroup } from "@/components/settings/SettingsPrimitives";
import { MotionPreferenceSettings } from "@/components/settings/MotionPreferenceSettings";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

export const Route = createFileRoute("/settings/barakah")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Barakah · Settings — ILWIR" }] }),
  component: BarakahSettingsPage,
});

type Key =
  | "barakah_mode"
  | "prayer_reminders_enabled"
  | "notif_silent_prayer"
  | "notif_minimal_mode"
  | "ramadan_auto_detect"
  | "friday_reminder"
  | "glow_mode";

type Prefs = Record<Key, boolean>;
type SaveState = "idle" | "saving" | "saved" | "error";

const RAMADAN_WINDOWS: Array<{ start: string; end: string }> = [
  { start: "2024-03-10", end: "2024-04-09" },
  { start: "2025-02-28", end: "2025-03-30" },
  { start: "2026-02-17", end: "2026-03-19" },
  { start: "2027-02-07", end: "2027-03-09" },
  { start: "2028-01-28", end: "2028-02-26" },
  { start: "2029-01-16", end: "2029-02-15" },
  { start: "2030-01-05", end: "2030-02-04" },
];

const isRamadanNow = () => {
  const now = new Date().toISOString().slice(0, 10);
  return RAMADAN_WINDOWS.some((w) => now >= w.start && now <= w.end);
};
const isFridayNow = () => new Date().getDay() === 5;

/** Sync a single boolean to the <html> data attribute used by global CSS. */
function applyAttr(attr: string, on: boolean) {
  if (typeof document === "undefined") return;
  if (on) document.documentElement.setAttribute(attr, "on");
  else document.documentElement.removeAttribute(attr);
}

function BarakahSettingsPage() {
  const { t, dir } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [state, setState] = useState<Record<Key, SaveState>>({
    barakah_mode: "idle",
    prayer_reminders_enabled: "idle",
    notif_silent_prayer: "idle",
    notif_minimal_mode: "idle",
    ramadan_auto_detect: "idle",
    friday_reminder: "idle",
    glow_mode: "idle",
  });
  const [tz, setTz] = useState<string>("UTC");

  useEffect(() => {
    try {
      setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    } catch {}
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      if (!uid || cancelled) return;
      setUserId(uid);
      const { data } = await supabase
        .from("profiles_private")
        .select(
          "barakah_mode, prayer_reminders_enabled, notif_silent_prayer, notif_minimal_mode, ramadan_auto_detect, friday_reminder, glow_mode, reminder_timezone",
        )
        .eq("id", uid)
        .maybeSingle();
      if (cancelled || !data) return;
      const d = data as Record<string, unknown>;
      const p: Prefs = {
        barakah_mode: (d.barakah_mode as boolean) ?? true,
        prayer_reminders_enabled: (d.prayer_reminders_enabled as boolean) ?? true,
        notif_silent_prayer: (d.notif_silent_prayer as boolean) ?? true,
        notif_minimal_mode: (d.notif_minimal_mode as boolean) ?? false,
        ramadan_auto_detect: (d.ramadan_auto_detect as boolean) ?? true,
        friday_reminder: (d.friday_reminder as boolean) ?? true,
        glow_mode: (d.glow_mode as boolean) ?? false,
      };
      setPrefs(p);
      // Push initial global ambience
      applyAttr("data-barakah", p.barakah_mode);
      applyAttr("data-glow", p.glow_mode);
      applyAttr("data-ramadan", p.ramadan_auto_detect && isRamadanNow());
      applyAttr("data-friday", p.friday_reminder && isFridayNow());

      // Persist detected timezone if it differs (best-effort, silent)
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detected && detected !== (d.reminder_timezone as string)) {
          await supabase
            .from("profiles_private")
            .update({ reminder_timezone: detected })
            .eq("id", uid);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(key: Key, next: boolean) {
    if (!userId || !prefs) return;
    const prev = prefs[key];
    setPrefs({ ...prefs, [key]: next });
    setState((s) => ({ ...s, [key]: "saving" }));

    // Optimistic global ambience sync
    if (key === "barakah_mode") applyAttr("data-barakah", next);
    if (key === "glow_mode") applyAttr("data-glow", next);
    if (key === "ramadan_auto_detect") applyAttr("data-ramadan", next && isRamadanNow());
    if (key === "friday_reminder") applyAttr("data-friday", next && isFridayNow());

    const { error } = await supabase
      .from("profiles_private")
      .update({ [key]: next } as never)
      .eq("id", userId);

    if (error) {
      setPrefs({ ...prefs, [key]: prev });
      // revert ambience
      if (key === "barakah_mode") applyAttr("data-barakah", prev);
      if (key === "glow_mode") applyAttr("data-glow", prev);
      if (key === "ramadan_auto_detect") applyAttr("data-ramadan", prev && isRamadanNow());
      if (key === "friday_reminder") applyAttr("data-friday", prev && isFridayNow());
      setState((s) => ({ ...s, [key]: "error" }));
      toast.error("Couldn't save preference");
      window.setTimeout(() => setState((s) => ({ ...s, [key]: "idle" })), 1800);
      return;
    }
    setState((s) => ({ ...s, [key]: "saved" }));
    track("settings.barakah_toggled", { key, enabled: next });
    window.setTimeout(() => setState((s) => ({ ...s, [key]: "idle" })), 1400);
  }

  const tracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";
  const ramadanActive = isRamadanNow();
  const fridayActive = isFridayNow();
  const loading = !prefs;

  const fridayHint = useMemo(
    () =>
      fridayActive
        ? `It's Friday — Jumu'ah cues active (${tz}).`
        : `Gentle Jumu'ah cues every Friday in ${tz}.`,
    [fridayActive, tz],
  );

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      {/* Ambient gold + emerald halo */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.25), transparent 70%), radial-gradient(40% 30% at 80% 10%, oklch(0.78 0.14 85 / 0.18), transparent 70%)",
        }}
      />

      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist backdrop-blur-xl transition hover:text-pearl hover:border-emerald-glow/40"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className={`text-[10px] font-semibold uppercase ${tracking} text-emerald-glow`}>
            {t("settings.eyebrow.experience")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            {t("settings.section.barakah")}
          </h1>
          <p className="mt-0.5 text-[11px] text-mist">
            Calmer pacing, prayer-aware quiet, and golden ambience — synced everywhere.
          </p>
        </div>
      </header>

      <main className="relative z-10 px-5 space-y-1">
        <SettingsGroup title="Barakah" icon={Moon}>
          <ToggleRow
            icon={Moon}
            label="Barakah mode"
            hint="Calmer animations, softer sounds, golden accents. Syncs globally."
            checked={prefs?.barakah_mode ?? false}
            state={state.barakah_mode}
            loading={loading}
            onChange={(v) => toggle("barakah_mode", v)}
          />
          <ToggleRow
            icon={BellRing}
            label="Islamic reminders"
            hint={`Prayer & dhikr nudges, timezone-aware (${tz}).`}
            checked={prefs?.prayer_reminders_enabled ?? false}
            state={state.prayer_reminders_enabled}
            loading={loading}
            onChange={(v) => toggle("prayer_reminders_enabled", v)}
          />
          <ToggleRow
            icon={VolumeX}
            label="Quiet mode during prayer"
            hint="Mutes non-urgent notifications inside prayer windows."
            checked={prefs?.notif_silent_prayer ?? false}
            state={state.notif_silent_prayer}
            loading={loading}
            onChange={(v) => toggle("notif_silent_prayer", v)}
          />
          <ToggleRow
            icon={AlarmClock}
            label="Prayer-aware notifications"
            hint="Smart queue — holds alerts during salah, releases after."
            checked={prefs?.notif_minimal_mode ?? false}
            state={state.notif_minimal_mode}
            loading={loading}
            onChange={(v) => toggle("notif_minimal_mode", v)}
          />
        </SettingsGroup>

        <SettingsGroup title="Seasons" icon={CloudMoon}>
          <ToggleRow
            icon={CloudMoon}
            label="Auto-detect Ramadan"
            hint={
              ramadanActive
                ? "Active now — Ramadan ambience is on."
                : "Lights up Ramadan ambience automatically during the holy month."
            }
            checked={prefs?.ramadan_auto_detect ?? false}
            state={state.ramadan_auto_detect}
            loading={loading}
            onChange={(v) => toggle("ramadan_auto_detect", v)}
            badge={ramadanActive ? "LIVE" : undefined}
          />
          <ToggleRow
            icon={CalendarDays}
            label="Jumu'ah reminders"
            hint={fridayHint}
            checked={prefs?.friday_reminder ?? false}
            state={state.friday_reminder}
            loading={loading}
            onChange={(v) => toggle("friday_reminder", v)}
            badge={fridayActive ? "TODAY" : undefined}
          />
        </SettingsGroup>

        <SettingsGroup title="Ambience" icon={Sparkles}>
          <ToggleRow
            icon={Sun}
            label="Golden glow"
            hint="Warm gold halo across the app. Applies instantly."
            checked={prefs?.glow_mode ?? false}
            state={state.glow_mode}
            loading={loading}
            onChange={(v) => toggle("glow_mode", v)}
            accent="gold"
          />
        </SettingsGroup>

        <MotionPreferenceSettings />
      </main>
    </div>
  );
}

function ToggleRow({
  icon: Icon,
  label,
  hint,
  checked,
  loading,
  state,
  onChange,
  badge,
  accent = "emerald",
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  checked: boolean;
  loading?: boolean;
  state: SaveState;
  onChange: (v: boolean) => void;
  badge?: string;
  accent?: "emerald" | "gold";
}) {
  const accentColor =
    accent === "gold" ? "text-gold" : "text-emerald-glow";
  const glow =
    accent === "gold"
      ? "0 0 28px -10px oklch(0.78 0.14 85 / 0.7)"
      : "0 0 28px -10px oklch(0.42 0.12 160 / 0.7)";

  if (loading) {
    return (
      <div className="flex items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 h-4 w-4 shrink-0 animate-pulse rounded bg-card" />
          <div className="min-w-0 space-y-1.5">
            <div className="h-3 w-32 animate-pulse rounded bg-card" />
            <div className="h-2.5 w-48 animate-pulse rounded bg-card/70" />
          </div>
        </div>
        <div className="h-5 w-9 animate-pulse rounded-full bg-card" />
      </div>
    );
  }

  return (
    <motion.div
      initial={false}
      animate={{
        boxShadow: checked ? glow : "0 0 0 0 transparent",
      }}
      transition={{ type: "spring", stiffness: 220, damping: 24 }}
      className="relative flex items-center justify-between gap-3 px-5 py-3.5"
    >
      {/* Animated active indicator bar */}
      <AnimatePresence>
        {checked && (
          <motion.span
            layout
            initial={{ opacity: 0, scaleY: 0.4 }}
            animate={{ opacity: 1, scaleY: 1 }}
            exit={{ opacity: 0, scaleY: 0.4 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className={`absolute inset-y-2 left-0 w-[3px] rounded-full ${
              accent === "gold" ? "bg-gold" : "bg-emerald-glow"
            }`}
            aria-hidden
          />
        )}
      </AnimatePresence>

      <span className="flex min-w-0 items-start gap-3">
        <motion.span
          whileHover={{ scale: 1.08, rotate: -3 }}
          transition={{ type: "spring", stiffness: 320, damping: 18 }}
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl border ${
            checked
              ? accent === "gold"
                ? "border-gold/40 bg-gold/10"
                : "border-emerald-glow/40 bg-emerald-glow/10"
              : "border-border bg-onyx/40"
          }`}
        >
          <Icon className={`h-3.5 w-3.5 ${accentColor}`} />
        </motion.span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="block truncate text-sm text-pearl">{label}</span>
            {badge && (
              <motion.span
                initial={{ scale: 0.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 320, damping: 18 }}
                className="rounded-full border border-gold/30 bg-gold/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.18em] text-gold"
              >
                {badge}
              </motion.span>
            )}
            <SaveBadge state={state} />
          </span>
          {hint && <span className="mt-0.5 block text-[11px] leading-snug text-mist">{hint}</span>}
        </span>
      </span>
      <Switch
        aria-label={label}
        checked={checked}
        disabled={state === "saving"}
        onCheckedChange={onChange}
      />
    </motion.div>
  );
}

function SaveBadge({ state }: { state: SaveState }) {
  return (
    <AnimatePresence mode="wait">
      {state === "saving" && (
        <motion.span
          key="saving"
          initial={{ opacity: 0, y: -2 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -2 }}
          className="inline-flex items-center gap-1 text-[9px] uppercase tracking-[0.18em] text-mist"
        >
          <Loader2 className="h-2.5 w-2.5 animate-spin" /> Saving
        </motion.span>
      )}
      {state === "saved" && (
        <motion.span
          key="saved"
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.7 }}
          transition={{ type: "spring", stiffness: 320, damping: 18 }}
          className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow"
        >
          <Check className="h-2.5 w-2.5" /> Saved
        </motion.span>
      )}
      {state === "error" && (
        <motion.span
          key="err"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-[0.18em] text-rose-300"
        >
          <AlertTriangle className="h-2.5 w-2.5" /> Retry
        </motion.span>
      )}
    </AnimatePresence>
  );
}
