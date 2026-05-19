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
  Send,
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
  | "notif_session_emails"
  | "notif_clubs"
  | "notif_messages"
  | "notif_mentions"
  | "notif_nearby"
  | "notif_silent_prayer"
  | "notif_drops"
  | "notif_achievements";

type Prefs = Record<NotifKey, boolean>;

const ROWS: { key: NotifKey; icon: LucideIcon; labelKey: string; hintKey?: string }[] = [
  { key: "notif_sessions",       icon: Bell,          labelKey: "settings.row.notifSessions" },
  { key: "notif_session_emails", icon: Bell,          labelKey: "settings.row.notifSessionEmails", hintKey: "settings.hint.notifSessionEmails" },
  { key: "notif_clubs",          icon: Users,         labelKey: "settings.row.notifClubs" },
  { key: "notif_messages",       icon: MessageCircle, labelKey: "settings.row.notifMessages" },
  { key: "notif_mentions",       icon: AtSign,        labelKey: "settings.row.notifMentions" },
  { key: "notif_nearby",         icon: MapPin,        labelKey: "settings.row.notifNearby" },
  { key: "notif_silent_prayer",  icon: Moon,          labelKey: "settings.row.notifSilent" },
  { key: "notif_drops",          icon: ShoppingBag,   labelKey: "settings.row.notifDrops" },
  { key: "notif_achievements",   icon: Award,         labelKey: "settings.row.notifAch" },
];

type ModeKey = "notif_minimal_mode" | "notif_digest_mode";
type AnyKey = NotifKey | ModeKey;

function NotificationsSettingsPage() {
  const { t, dir } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [modes, setModes] = useState<{ notif_minimal_mode: boolean; notif_digest_mode: boolean } | null>(null);
  const [quietStart, setQuietStart] = useState<string>(""); // "HH:MM"
  const [quietEnd, setQuietEnd] = useState<string>("");
  const [savingKey, setSavingKey] = useState<AnyKey | "quiet_hours" | null>(null);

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
          "notif_sessions, notif_session_emails, notif_clubs, notif_messages, notif_mentions, notif_nearby, notif_silent_prayer, notif_drops, notif_achievements, notif_minimal_mode, notif_digest_mode, notif_quiet_start, notif_quiet_end",
        )
        .eq("id", uid)
        .maybeSingle();
      if (cancelled || error || !data) return;
      setPrefs({
        notif_sessions: data.notif_sessions,
        notif_session_emails: (data as any).notif_session_emails ?? true,
        notif_clubs: data.notif_clubs,
        notif_messages: data.notif_messages,
        notif_mentions: data.notif_mentions,
        notif_nearby: data.notif_nearby,
        notif_silent_prayer: data.notif_silent_prayer,
        notif_drops: data.notif_drops,
        notif_achievements: data.notif_achievements,
      });
      setModes({
        notif_minimal_mode: !!data.notif_minimal_mode,
        notif_digest_mode: !!data.notif_digest_mode,
      });
      setQuietStart((data.notif_quiet_start ?? "").toString().slice(0, 5));
      setQuietEnd((data.notif_quiet_end ?? "").toString().slice(0, 5));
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
    const { error } = await supabase
      .from("profiles_private")
      .update({ [key]: next } as any)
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

  async function toggleMode(key: ModeKey, next: boolean) {
    if (!userId || !modes) return;
    const prev = modes[key];
    setModes({ ...modes, [key]: next });
    setSavingKey(key);
    const { error } = await supabase
      .from("profiles_private")
      .update({ [key]: next } as any)
      .eq("id", userId);
    setSavingKey(null);
    if (error) {
      setModes({ ...modes, [key]: prev });
      toast.error("Couldn't save preference");
      return;
    }
    track("settings.notif_mode_toggled", { key, enabled: next });
  }

  async function saveQuietHours(start: string, end: string) {
    if (!userId) return;
    setSavingKey("quiet_hours");
    const patch: any = {
      notif_quiet_start: start || null,
      notif_quiet_end: end || null,
    };
    const { error } = await supabase
      .from("profiles_private")
      .update(patch)
      .eq("id", userId);
    setSavingKey(null);
    if (error) {
      toast.error("Couldn't save quiet hours");
      return;
    }
    toast.success("Quiet hours saved");
    track("settings.quiet_hours_saved", { start, end });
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

      <main className="relative z-10 px-5 space-y-4">
        {/* Defaults / modes */}
        <SettingsGroup title="Defaults" icon={Sparkles}>
          <ModeRow
            icon={VolumeX}
            label="Minimal mode"
            hint="Only critical alerts — silences everything else."
            checked={modes?.notif_minimal_mode ?? false}
            disabled={!modes || savingKey === "notif_minimal_mode"}
            onChange={(v) => toggleMode("notif_minimal_mode", v)}
          />
          <ModeRow
            icon={Clock}
            label="Daily digest"
            hint="Batch non-urgent notifications into one daily summary."
            checked={modes?.notif_digest_mode ?? false}
            disabled={!modes || savingKey === "notif_digest_mode"}
            onChange={(v) => toggleMode("notif_digest_mode", v)}
          />
        </SettingsGroup>

        {/* Quiet hours */}
        <SettingsGroup title="Quiet hours" icon={Moon}>
          <div className="px-5 py-4 space-y-3">
            <p className="text-[11px] text-mist">
              During these hours we'll hold non-urgent notifications until morning.
            </p>
            <div className="flex items-end gap-3">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] uppercase tracking-[0.2em] text-mist">From</span>
                <input
                  type="time"
                  value={quietStart}
                  onChange={(e) => setQuietStart(e.target.value)}
                  className="rounded-lg border border-border bg-background/60 px-3 py-2 text-sm text-pearl"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] uppercase tracking-[0.2em] text-mist">To</span>
                <input
                  type="time"
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(e.target.value)}
                  className="rounded-lg border border-border bg-background/60 px-3 py-2 text-sm text-pearl"
                />
              </label>
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setQuietStart("");
                  setQuietEnd("");
                  saveQuietHours("", "");
                }}
                className="rounded-full border border-border px-3 py-1.5 text-xs text-mist hover:text-pearl"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={savingKey === "quiet_hours"}
                onClick={() => saveQuietHours(quietStart, quietEnd)}
                className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs text-emerald-100 disabled:opacity-50"
              >
                {savingKey === "quiet_hours" ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </SettingsGroup>

        {/* Per-category toggles */}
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

        {/* Test push */}
        <SettingsGroup title="Try it" icon={Send}>
          <TestPushRow />
        </SettingsGroup>
      </main>
    </div>
  );
}

function ModeRow({
  icon: Icon,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3.5">
      <span className="flex min-w-0 items-start gap-3">
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-glow" />
        <span className="min-w-0">
          <span className="block truncate text-sm text-pearl">{label}</span>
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

function TestPushRow() {
  const [status, setStatus] = useState<NotificationPermission | "unsupported">(
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported",
  );
  const [sending, setSending] = useState(false);

  async function send() {
    if (status === "unsupported") {
      toast.error("This browser doesn't support notifications");
      return;
    }
    setSending(true);
    try {
      let perm = Notification.permission;
      if (perm === "default") {
        perm = await Notification.requestPermission();
        setStatus(perm);
      }
      if (perm !== "granted") {
        toast.error("Notification permission denied");
        return;
      }
      new Notification("ILWIR", {
        body: "No Ego. Just ILWIR. — This is how your alerts will look.",
        icon: "/favicon.ico",
        tag: "ilwir-test",
      });
      toast.success("Sent");
      track("settings.test_notification_sent", {});
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't send");
    } finally {
      setSending(false);
    }
  }

  const label =
    status === "unsupported"
      ? "Notifications unavailable"
      : status === "denied"
        ? "Permission denied — re-enable in browser settings"
        : status === "granted"
          ? "Send a test notification"
          : "Allow & send a test notification";

  return (
    <button
      type="button"
      onClick={send}
      disabled={sending || status === "unsupported" || status === "denied"}
      className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-card disabled:opacity-50"
    >
      <span className="flex min-w-0 items-center gap-3">
        <Send className="h-4 w-4 shrink-0 text-emerald-glow" />
        <span className="block min-w-0 truncate text-sm text-pearl">{label}</span>
      </span>
      <span className="text-[10px] uppercase tracking-[0.2em] text-mist">
        {sending ? "Sending…" : status}
      </span>
    </button>
  );
}
