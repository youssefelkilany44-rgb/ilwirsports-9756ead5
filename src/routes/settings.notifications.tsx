import { useEffect, useState } from "react";
import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Bell,
  Users,
  MessageCircle,
  AtSign,
  MapPin,
  Moon,
  ShoppingBag,
  Award,
  VolumeX,
  Sparkles,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { SettingsGroup } from "@/components/settings/SettingsPrimitives";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

export const Route = createFileRoute("/settings/notifications")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Notifications · Settings — ILWIR" }] }),
  component: NotificationsSettingsPage,
});

type NotifKey =
  | "notif_sessions"
  | "notif_clubs"
  | "notif_messages"
  | "notif_mentions"
  | "notif_nearby"
  | "notif_silent_prayer"
  | "notif_drops"
  | "notif_achievements";

type Prefs = Record<NotifKey, boolean>;

const ROWS: { key: NotifKey; icon: LucideIcon; labelKey: string; hintKey?: string }[] = [
  { key: "notif_sessions",      icon: Bell,          labelKey: "settings.row.notifSessions" },
  { key: "notif_clubs",         icon: Users,         labelKey: "settings.row.notifClubs" },
  { key: "notif_messages",      icon: MessageCircle, labelKey: "settings.row.notifMessages" },
  { key: "notif_mentions",      icon: AtSign,        labelKey: "settings.row.notifMentions" },
  { key: "notif_nearby",        icon: MapPin,        labelKey: "settings.row.notifNearby" },
  { key: "notif_silent_prayer", icon: Moon,          labelKey: "settings.row.notifSilent" },
  { key: "notif_drops",         icon: ShoppingBag,   labelKey: "settings.row.notifDrops" },
  { key: "notif_achievements",  icon: Award,         labelKey: "settings.row.notifAch" },
];

function NotificationsSettingsPage() {
  const { t, dir } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [savingKey, setSavingKey] = useState<NotifKey | null>(null);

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
          "notif_sessions, notif_clubs, notif_messages, notif_mentions, notif_nearby, notif_silent_prayer, notif_drops, notif_achievements",
        )
        .eq("id", uid)
        .maybeSingle();
      if (cancelled || error || !data) return;
      setPrefs({
        notif_sessions: data.notif_sessions,
        notif_clubs: data.notif_clubs,
        notif_messages: data.notif_messages,
        notif_mentions: data.notif_mentions,
        notif_nearby: data.notif_nearby,
        notif_silent_prayer: data.notif_silent_prayer,
        notif_drops: data.notif_drops,
        notif_achievements: data.notif_achievements,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle(key: NotifKey, next: boolean) {
    if (!userId || !prefs) return;
    const prev = prefs[key];
    setPrefs({ ...prefs, [key]: next });
    setSavingKey(key);
    // Build a single-field patch with the proper static type per key.
    const patch = (() => {
      switch (key) {
        case "notif_sessions": return { notif_sessions: next };
        case "notif_clubs": return { notif_clubs: next };
        case "notif_messages": return { notif_messages: next };
        case "notif_mentions": return { notif_mentions: next };
        case "notif_nearby": return { notif_nearby: next };
        case "notif_silent_prayer": return { notif_silent_prayer: next };
        case "notif_drops": return { notif_drops: next };
        case "notif_achievements": return { notif_achievements: next };
      }
    })();
    const { error } = await supabase
      .from("profiles_private")
      .update(patch)
      .eq("id", userId);
    setSavingKey(null);
    if (error) {
      setPrefs({ ...prefs, [key]: prev });
      toast.error("Couldn't save preference");
      track("settings.notif_toggle_failed", { key, message: error.message });
      return;
    }
    track("settings.notif_toggled", { key, enabled: next });
  }

  const tracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";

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
            {t("settings.eyebrow.alerts")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            {t("settings.section.notifications")}
          </h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        <SettingsGroup title={t("settings.section.notifications")} icon={Bell}>
          {ROWS.map(({ key, icon: Icon, labelKey }) => {
            const checked = prefs?.[key] ?? false;
            const loading = !prefs;
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-3 px-5 py-3.5"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0 text-emerald-glow" />
                  <span className="block min-w-0 truncate text-sm text-pearl">
                    {t(labelKey)}
                  </span>
                </span>
                <Switch
                  aria-label={t(labelKey)}
                  checked={checked}
                  disabled={loading || savingKey === key}
                  onCheckedChange={(v) => toggle(key, v)}
                />
              </div>
            );
          })}
        </SettingsGroup>
      </main>
    </div>
  );
}
