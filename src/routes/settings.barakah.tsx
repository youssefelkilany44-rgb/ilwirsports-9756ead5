import { useEffect, useState } from "react";
import { createFileRoute, redirect, Link } from "@tanstack/react-router";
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
  | "ramadan_auto_detect"
  | "friday_reminder"
  | "glow_mode";

type Prefs = Record<Key, boolean>;

// Auto-detect: 30 days from current Gregorian → approximate Ramadan window.
// Ramadan ~ 9th lunar month. Use a coarse table for 2024-2030 (UTC date ranges).
const RAMADAN_WINDOWS: Array<{ start: string; end: string }> = [
  { start: "2024-03-10", end: "2024-04-09" },
  { start: "2025-02-28", end: "2025-03-30" },
  { start: "2026-02-17", end: "2026-03-19" },
  { start: "2027-02-07", end: "2027-03-09" },
  { start: "2028-01-28", end: "2028-02-26" },
  { start: "2029-01-16", end: "2029-02-15" },
  { start: "2030-01-05", end: "2030-02-04" },
];

function isRamadanNow(): boolean {
  const now = new Date().toISOString().slice(0, 10);
  return RAMADAN_WINDOWS.some((w) => now >= w.start && now <= w.end);
}

function isFridayNow(): boolean {
  return new Date().getDay() === 5;
}

function BarakahSettingsPage() {
  const { t, dir } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [saving, setSaving] = useState<Key | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      if (!uid || cancelled) return;
      setUserId(uid);
      const { data, error } = await supabase
        .from("profiles_private")
        .select(
          "barakah_mode, prayer_reminders_enabled, notif_silent_prayer, ramadan_auto_detect, friday_reminder, glow_mode",
        )
        .eq("id", uid)
        .maybeSingle();
      if (cancelled || error || !data) return;
      setPrefs({
        barakah_mode: (data as any).barakah_mode ?? true,
        prayer_reminders_enabled: (data as any).prayer_reminders_enabled ?? true,
        notif_silent_prayer: (data as any).notif_silent_prayer ?? true,
        ramadan_auto_detect: (data as any).ramadan_auto_detect ?? true,
        friday_reminder: (data as any).friday_reminder ?? true,
        glow_mode: (data as any).glow_mode ?? false,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(key: Key, next: boolean) {
    if (!userId || !prefs) return;
    const prev = prefs[key];
    setPrefs({ ...prefs, [key]: next });
    setSaving(key);
    const { error } = await supabase
      .from("profiles_private")
      .update({ [key]: next } as any)
      .eq("id", userId);
    setSaving(null);
    if (error) {
      setPrefs({ ...prefs, [key]: prev });
      toast.error("Couldn't save preference");
      return;
    }
    track("settings.barakah_toggled", { key, enabled: next });
  }

  const tracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";
  const ramadanActive = isRamadanNow();
  const fridayActive = isFridayNow();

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
          to="/settings"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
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
        </div>
      </header>

      <main className="relative z-10 px-5 space-y-1">
        <SettingsGroup title="Barakah" icon={Moon}>
          <ToggleRow
            icon={Moon}
            label="Barakah mode"
            hint="Calmer pacing, spiritual cues, golden accents."
            checked={prefs?.barakah_mode ?? false}
            disabled={!prefs || saving === "barakah_mode"}
            onChange={(v) => toggle("barakah_mode", v)}
          />
          <ToggleRow
            icon={BellRing}
            label="Islamic reminders"
            hint="Prayer, dhikr, and dua nudges at chosen times."
            checked={prefs?.prayer_reminders_enabled ?? false}
            disabled={!prefs || saving === "prayer_reminders_enabled"}
            onChange={(v) => toggle("prayer_reminders_enabled", v)}
          />
          <ToggleRow
            icon={VolumeX}
            label="Quiet mode during prayer"
            hint="Silences non-urgent alerts around prayer windows."
            checked={prefs?.notif_silent_prayer ?? false}
            disabled={!prefs || saving === "notif_silent_prayer"}
            onChange={(v) => toggle("notif_silent_prayer", v)}
          />
          <ToggleRow
            icon={AlarmClock}
            label="Prayer-aware notifications"
            hint="Hold non-urgent notifications during prayer time."
            checked={prefs?.notif_silent_prayer ?? false}
            disabled={!prefs || saving === "notif_silent_prayer"}
            onChange={(v) => toggle("notif_silent_prayer", v)}
          />
        </SettingsGroup>

        <SettingsGroup title="Seasons" icon={CloudMoon}>
          <ToggleRow
            icon={CloudMoon}
            label="Auto-detect Ramadan"
            hint={
              ramadanActive
                ? "Active now — Ramadan ambience is on."
                : "Automatically light up Ramadan ambience during the holy month."
            }
            checked={prefs?.ramadan_auto_detect ?? false}
            disabled={!prefs || saving === "ramadan_auto_detect"}
            onChange={(v) => toggle("ramadan_auto_detect", v)}
            badge={ramadanActive ? "LIVE" : undefined}
          />
          <ToggleRow
            icon={CalendarDays}
            label="Jumu'ah reminders"
            hint={
              fridayActive
                ? "It's Friday — gentle Jumu'ah cues are showing today."
                : "Gentle Jumu'ah cues every Friday."
            }
            checked={prefs?.friday_reminder ?? false}
            disabled={!prefs || saving === "friday_reminder"}
            onChange={(v) => toggle("friday_reminder", v)}
            badge={fridayActive ? "TODAY" : undefined}
          />
        </SettingsGroup>

        <SettingsGroup title="Ambience" icon={Sparkles}>
          <ToggleRow
            icon={Sun}
            label="Golden glow"
            hint="Adds a subtle gold ambient halo across the app."
            checked={prefs?.glow_mode ?? false}
            disabled={!prefs || saving === "glow_mode"}
            onChange={(v) => toggle("glow_mode", v)}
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
  disabled,
  onChange,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
  badge?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3.5">
      <span className="flex min-w-0 items-start gap-3">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="block truncate text-sm text-pearl">{label}</span>
            {badge && (
              <span className="rounded-full border border-gold/30 bg-gold/10 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.18em] text-gold">
                {badge}
              </span>
            )}
          </span>
          {hint && <span className="block text-[11px] text-mist">{hint}</span>}
        </span>
      </span>
      <Switch
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </div>
  );
}
