import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  getMyMarketingConsent,
  setMyMarketingConsent,
} from "@/lib/email/marketing-consent.functions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Bell, Users, MessageCircle, AtSign, MapPin, Moon, ShoppingBag, Award, VolumeX, Clock, Send, ChevronRight, Check, Loader2, AlertTriangle, ShieldAlert, type LucideIcon } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { Switch } from "@/components/ui/switch";
import { SettingsGroup } from "@/components/settings/SettingsPrimitives";
import { useI18n } from "@/lib/i18n";
import { requestPushPermission, getDeviceToken, reRegisterDevice, unregisterDevice } from "@/lib/fcm";
import { useServerFn } from "@tanstack/react-start";
import { sendTestPushToSelf } from "@/lib/push-test.functions";
import { track } from "@/lib/analytics";
import { toast } from "sonner";
import { PushSubscribeCard } from "@/components/notifications/PushSubscribeCard";
import { WhatsAppOptInRow } from "@/components/settings/WhatsAppOptInRow";
import { usePushState } from "@/hooks/use-push-state";
import { BackButton } from "@/components/navigation/BackButton";
import {
  useChatSystemNotifEnabled,
  setChatSystemNotifEnabled,
} from "@/lib/chat-system-notif-prefs";

export const Route = createFileRoute("/settings/notifications")({
  beforeLoad: () => requireAuthClient(),
  validateSearch: (search): { returnTo?: string } => {
    const r = (search as Record<string, unknown>).returnTo;
    return typeof r === "string" && r.startsWith("/") && !r.startsWith("//") ? { returnTo: r } : {};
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
  | "notif_achievements"
  | "notif_promos"
  | "notif_orders"
  | "notif_deen"
  | "notif_host_updates"
  | "notif_referrals";

type ModeKey = "notif_minimal_mode" | "notif_digest_mode";
type AnyKey = NotifKey | ModeKey | "quiet_hours" | "digest_time";
type SaveState = "idle" | "saving" | "saved" | "error";
type Prefs = Record<NotifKey, boolean>;
type Modes = Record<ModeKey, boolean>;

const ROWS: {
  key: NotifKey;
  icon: LucideIcon;
  label: string;
  hint: string;
  to?: string;
  needsPermission?: "geolocation";
}[] = [
  {
    key: "notif_sessions",
    icon: Bell,
    label: "Sessions",
    hint: "Joins, updates, cancellations — deep link to the session.",
    to: "/sessions",
  },
  {
    key: "notif_session_emails",
    icon: Send,
    label: "Session emails from hosts",
    hint: "Email alerts from organizers (respects email prefs).",
  },
  {
    key: "notif_clubs",
    icon: Users,
    label: "Clubs",
    hint: "Updates from clubs you've joined.",
    to: "/clubs",
  },
  {
    key: "notif_messages",
    icon: MessageCircle,
    label: "Messages",
    hint: "Chat notifications with unread badge sync.",
    to: "/chats",
  },
  {
    key: "notif_mentions",
    icon: AtSign,
    label: "Mentions",
    hint: "When you're tagged — deep link to the comment.",
    to: "/notifications",
  },
  {
    key: "notif_nearby",
    icon: MapPin,
    label: "Nearby matches",
    hint: "Location-aware alerts. Needs location permission.",
    to: "/discover",
    needsPermission: "geolocation",
  },
  {
    key: "notif_silent_prayer",
    icon: Moon,
    label: "Prayer-aware silent hours",
    hint: "Auto-mute during salah windows. Tune in Barakah settings.",
    to: "/settings/barakah",
  },
  {
    key: "notif_drops",
    icon: ShoppingBag,
    label: "Store drops",
    hint: "Launches & restocks with smart frequency.",
    to: "/store",
  },
  {
    key: "notif_achievements",
    icon: Award,
    label: "Achievement alerts",
    hint: "Trophies, streaks, and milestones — realtime.",
    to: "/profile",
  },
  {
    key: "notif_orders",
    icon: ShoppingBag,
    label: "Orders & payments",
    hint: "Order status, receipts, and payment updates.",
    to: "/orders",
  },
  {
    key: "notif_deen",
    icon: Moon,
    label: "Deen reminders",
    hint: "Prayer nudges, streak celebrations, Friday reminders.",
    to: "/settings/barakah",
  },
  {
    key: "notif_host_updates",
    icon: Users,
    label: "Host updates",
    hint: "Announcements from hosts of sessions you've joined.",
  },
  {
    key: "notif_referrals",
    icon: AtSign,
    label: "Referrals",
    hint: "When someone joins with your invite or you earn rewards.",
  },
  {
    key: "notif_promos",
    icon: ShoppingBag,
    label: "Store promotions",
    hint: "Deals, drops, and marketing offers. Off by default.",
    to: "/store",
  },
];

function NotificationsSettingsPage() {
  const { t, dir } = useI18n();
  const uidMaybe = useUserId();
  const userId = uidMaybe ?? null;
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [modes, setModes] = useState<Modes | null>(null);
  const [quietStart, setQuietStart] = useState<string>("");
  const [quietEnd, setQuietEnd] = useState<string>("");
  const [digestTime, setDigestTime] = useState<string>("09:00");
  const [tz, setTz] = useState<string>("UTC");
  const [state, setState] = useState<Record<string, SaveState>>({});
  const [geoState, setGeoState] = useState<PermissionState | "unsupported" | "unknown">("unknown");

  useEffect(() => {
    try {
      setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    } catch {}
    if (typeof navigator !== "undefined" && "permissions" in navigator) {
      navigator.permissions
        .query({ name: "geolocation" as PermissionName })
        .then((p) => {
          setGeoState(p.state);
          p.onchange = () => setGeoState(p.state);
        })
        .catch(() => setGeoState("unsupported"));
    } else {
      setGeoState("unsupported");
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    const uid = userId;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("profiles_private")
        .select(
          "notif_sessions, notif_session_emails, notif_clubs, notif_messages, notif_mentions, notif_nearby, notif_silent_prayer, notif_drops, notif_achievements, notif_promos, notif_orders, notif_deen, notif_host_updates, notif_referrals, notif_minimal_mode, notif_digest_mode, notif_quiet_start, notif_quiet_end, reminder_time, reminder_timezone",
        )
        .eq("id", uid)
        .maybeSingle();
      if (cancelled || !data) return;
      const d = data as Record<string, unknown>;
      setPrefs({
        notif_sessions: (d.notif_sessions as boolean) ?? true,
        notif_session_emails: (d.notif_session_emails as boolean) ?? true,
        notif_clubs: (d.notif_clubs as boolean) ?? true,
        notif_messages: (d.notif_messages as boolean) ?? true,
        notif_mentions: (d.notif_mentions as boolean) ?? true,
        notif_nearby: (d.notif_nearby as boolean) ?? true,
        notif_silent_prayer: (d.notif_silent_prayer as boolean) ?? true,
        notif_drops: (d.notif_drops as boolean) ?? false,
        notif_achievements: (d.notif_achievements as boolean) ?? true,
        notif_promos: (d.notif_promos as boolean) ?? false,
        notif_orders: (d.notif_orders as boolean) ?? true,
        notif_deen: (d.notif_deen as boolean) ?? true,
        notif_host_updates: (d.notif_host_updates as boolean) ?? true,
        notif_referrals: (d.notif_referrals as boolean) ?? true,
      });
      setModes({
        notif_minimal_mode: !!d.notif_minimal_mode,
        notif_digest_mode: !!d.notif_digest_mode,
      });
      setQuietStart(((d.notif_quiet_start as string) ?? "").toString().slice(0, 5));
      setQuietEnd(((d.notif_quiet_end as string) ?? "").toString().slice(0, 5));
      setDigestTime(((d.reminder_time as string) ?? "09:00").toString().slice(0, 5));
      // Persist detected timezone silently if different
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detected && detected !== (d.reminder_timezone as string)) {
          await supabase
            .from("profiles_private")
            .update({ reminder_timezone: detected } as never)
            .eq("id", uid);
        }
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  function setSaveState(key: string, s: SaveState, autoReset = true) {
    setState((cur) => ({ ...cur, [key]: s }));
    if (autoReset && (s === "saved" || s === "error")) {
      window.setTimeout(
        () => setState((cur) => ({ ...cur, [key]: "idle" })),
        s === "saved" ? 1400 : 1800,
      );
    }
  }

  async function patch(key: AnyKey, fields: Record<string, unknown>) {
    if (!userId) return false;
    setSaveState(key, "saving", false);
    const { error } = await supabase
      .from("profiles_private")
      .update(fields as never)
      .eq("id", userId);
    if (error) {
      setSaveState(key, "error");
      toast.error("Couldn't save preference");
      return false;
    }
    setSaveState(key, "saved");
    return true;
  }

  async function toggle(key: NotifKey, next: boolean) {
    if (!prefs) return;
    const prev = prefs[key];
    setPrefs({ ...prefs, [key]: next });
    if (key === "notif_nearby" && next && geoState === "denied") {
      // Try to re-request through geolocation API which surfaces UA prompt
      try {
        navigator.geolocation.getCurrentPosition(
          () => setGeoState("granted"),
          () => {
            toast.warning(
              "Location permission denied — enable in browser to receive nearby alerts",
            );
          },
        );
      } catch {}
    }
    const ok = await patch(key, { [key]: next });
    if (!ok) setPrefs({ ...prefs, [key]: prev });
    else track("settings.notif_toggled", { key, enabled: next });
  }

  async function toggleMode(key: ModeKey, next: boolean) {
    if (!modes) return;
    const prev = modes[key];
    setModes({ ...modes, [key]: next });
    const ok = await patch(key, { [key]: next });
    if (!ok) setModes({ ...modes, [key]: prev });
    else track("settings.notif_mode_toggled", { key, enabled: next });
  }

  async function saveQuietHours(start: string, end: string) {
    const ok = await patch("quiet_hours", {
      notif_quiet_start: start || null,
      notif_quiet_end: end || null,
    });
    if (ok) {
      toast.success("Quiet hours saved");
      track("settings.quiet_hours_saved", { start, end });
    }
  }

  async function saveDigestTime(time: string) {
    const ok = await patch("digest_time", { reminder_time: time });
    if (ok) track("settings.digest_time_saved", { time });
  }

  const tracking = dir === "rtl" ? "tracking-[0.1em]" : "tracking-[0.3em]";
  const loading = !prefs || !modes;
  const minimal = modes?.notif_minimal_mode ?? false;

  const quietHelper = useMemo(() => {
    if (!quietStart && !quietEnd) return `Off — set a window to mute non-urgent alerts. (${tz})`;
    if (quietStart && quietEnd)
      return `Active ${quietStart}–${quietEnd} ${tz}. Auto-resumes after.`;
    return `Set both From and To to enable. (${tz})`;
  }, [quietStart, quietEnd, tz]);

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%), radial-gradient(40% 30% at 80% 10%, oklch(0.78 0.14 85 / 0.15), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/profile" />
        <div className="min-w-0 flex-1">
          <p className={`text-[10px] font-semibold uppercase ${tracking} text-emerald-glow`}>
            {t("settings.eyebrow.alerts")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">
            {t("settings.section.notifications")}
          </h1>
          <p className="mt-0.5 text-[11px] text-mist">Realtime sync · timezone {tz} · autosaved.</p>
        </div>
      </header>

      <main className="relative z-10 px-5 space-y-4">
        <div className="mt-4">
          <PushSubscribeCard />
        </div>
        {/* Minimal-mode banner */}
        <AnimatePresence>
          {minimal && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ type: "spring", stiffness: 260, damping: 22 }}
              className="mt-4 flex items-center gap-2 rounded-2xl border border-gold/30 bg-gold/10 px-4 py-2.5 backdrop-blur-xl"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-gold" />
              <p className="text-[11px] text-gold/90">
                Minimal mode is on — only critical alerts will reach you.
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Modes */}
        <SettingsGroup title="Defaults" icon={DiamondIcon}>
          <ToggleRow
            icon={VolumeX}
            label="Minimal mode"
            hint="Only critical alerts. Mutes everything else, instantly."
            checked={modes?.notif_minimal_mode ?? false}
            state={state.notif_minimal_mode ?? "idle"}
            loading={loading}
            onChange={(v) => toggleMode("notif_minimal_mode", v)}
          />
          <ToggleRow
            icon={Clock}
            label="Daily digest"
            hint="Combine low-priority notifications into one daily summary."
            checked={modes?.notif_digest_mode ?? false}
            state={state.notif_digest_mode ?? "idle"}
            loading={loading}
            onChange={(v) => toggleMode("notif_digest_mode", v)}
          />
          <AnimatePresence initial={false}>
            {modes?.notif_digest_mode && (
              <motion.div
                key="digest-time"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ type: "spring", stiffness: 220, damping: 26 }}
                className="overflow-hidden"
              >
                <div className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <span className="min-w-0">
                    <span className="block text-sm text-pearl">Delivery time</span>
                    <span className="block text-[11px] text-mist">
                      Sent daily at this local time ({tz}).
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <SaveBadge state={state.digest_time ?? "idle"} />
                    <input
                      type="time"
                      value={digestTime}
                      onChange={(e) => {
                        setDigestTime(e.target.value);
                      }}
                      onBlur={() => digestTime && saveDigestTime(digestTime)}
                      className="rounded-lg border border-border bg-background/60 px-3 py-2 text-sm text-pearl focus:border-emerald-glow/60 focus:outline-none"
                    />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </SettingsGroup>

        {/* Quiet hours */}
        <SettingsGroup title="Quiet hours" icon={Moon}>
          <div className="px-5 py-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-mist">{quietHelper}</p>
              <SaveBadge state={state.quiet_hours ?? "idle"} />
            </div>
            <div className="flex items-end gap-3">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] uppercase tracking-[0.2em] text-mist">From</span>
                <input
                  type="time"
                  value={quietStart}
                  onChange={(e) => setQuietStart(e.target.value)}
                  className="rounded-lg border border-border bg-background/60 px-3 py-2 text-sm text-pearl focus:border-emerald-glow/60 focus:outline-none"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[10px] uppercase tracking-[0.2em] text-mist">To</span>
                <input
                  type="time"
                  value={quietEnd}
                  onChange={(e) => setQuietEnd(e.target.value)}
                  className="rounded-lg border border-border bg-background/60 px-3 py-2 text-sm text-pearl focus:border-emerald-glow/60 focus:outline-none"
                />
              </label>
            </div>
            <div className="flex gap-2 justify-end">
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={() => {
                  setQuietStart("");
                  setQuietEnd("");
                  saveQuietHours("", "");
                }}
                className="rounded-full border border-border px-3 py-1.5 text-xs text-mist transition hover:text-pearl hover:border-mist/40"
              >
                Clear
              </motion.button>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                disabled={state.quiet_hours === "saving"}
                onClick={() => {
                  if (quietStart && !quietEnd) {
                    toast.error("Set an end time too");
                    return;
                  }
                  if (!quietStart && quietEnd) {
                    toast.error("Set a start time too");
                    return;
                  }
                  saveQuietHours(quietStart, quietEnd);
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-glow/40 bg-emerald-glow/15 px-3 py-1.5 text-xs font-semibold text-pearl shadow-[0_0_18px_-6px_var(--emerald-glow)] transition disabled:opacity-50"
              >
                {state.quiet_hours === "saving" && <Loader2 className="h-3 w-3 animate-spin" />}
                {state.quiet_hours === "saving" ? "Saving" : "Save"}
              </motion.button>
            </div>
          </div>
        </SettingsGroup>

        {/* Per-category toggles */}
        <SettingsGroup title={t("settings.section.notifications")} icon={Bell}>
          {ROWS.map((row) => (
            <CategoryRow
              key={row.key}
              icon={row.icon}
              label={row.label}
              hint={row.hint}
              to={row.to}
              checked={prefs?.[row.key] ?? false}
              state={state[row.key] ?? "idle"}
              loading={loading}
              dimmed={minimal && row.key !== "notif_messages" && row.key !== "notif_mentions"}
              warning={
                row.needsPermission === "geolocation" &&
                (prefs?.[row.key] ?? false) &&
                geoState === "denied"
                  ? "Location permission denied"
                  : undefined
              }
              onChange={(v) => toggle(row.key, v)}
            />
          ))}
        </SettingsGroup>

        {/* Chat lifecycle alerts (host lock / unlock / end) */}
        <SettingsGroup title="Chat alerts" icon={MessageCircle}>
          <ChatSystemNotifsRow />
        </SettingsGroup>

        {/* AI Confirm Calls — player consent */}
        <SettingsGroup title="AI Confirm Calls" icon={Bell}>
          <AllowAiCallsRow />
        </SettingsGroup>

        {/* Marketing email opt-in (default OFF; transactional mail is unaffected) */}
        <SettingsGroup title="Marketing emails" icon={AtSign}>
          <MarketingEmailRow />
        </SettingsGroup>

        {/* WhatsApp session links (026 T051; default OFF, phone-verified only) */}
        <SettingsGroup title="WhatsApp" icon={MessageCircle}>
          <WhatsAppOptInRow />
        </SettingsGroup>

        {/* Test push */}
        <SettingsGroup title="Try it" icon={Send}>
          <TestPushRow />
        </SettingsGroup>
      </main>
    </div>
  );
}

/**
 * Marketing email consent. Off unless the user switches it on; never pre-ticked.
 * Reads and writes only the caller's own consent through server functions.
 */
export function MarketingEmailRow() {
  const getConsent = useServerFn(getMyMarketingConsent);
  const setConsent = useServerFn(setMyMarketingConsent);
  const { t } = useI18n();
  const hintId = useId();
  const [optedIn, setOptedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  useEffect(() => {
    let cancelled = false;
    getConsent()
      .then((r) => {
        if (cancelled) return;
        setOptedIn(r.opted_in);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadError(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [getConsent]);

  const onChange = async (next: boolean) => {
    const prev = optedIn;
    setOptedIn(next);
    setSaving(true);
    setStatus("idle");
    try {
      const r = await setConsent({ data: { opt_in: next } });
      setOptedIn(r.opted_in);
      setStatus("saved");
    } catch {
      setOptedIn(prev);
      setStatus("error");
    } finally {
      setSaving(false);
    }
  };

  const disabled = loading || loadError || saving;

  return (
    <div className="flex items-start justify-between gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-pearl">{t("settings.marketing.title")}</p>
        <p id={hintId} className="mt-1 text-[11px] leading-snug text-mist">
          {t("settings.marketing.hint")}
        </p>
        <div
          role="status"
          aria-live="polite"
          className="mt-1 min-h-[1rem] text-[11px] text-emerald-glow"
        >
          {loading && t("settings.marketing.loading")}
          {!loading &&
            status === "saved" &&
            (optedIn ? t("settings.marketing.savedOn") : t("settings.marketing.savedOff"))}
        </div>
        {loadError && (
          <p role="alert" className="mt-1 text-[11px] text-rose-200">
            {t("settings.marketing.loadError")}
          </p>
        )}
        {!loadError && status === "error" && (
          <p role="alert" className="mt-1 text-[11px] text-rose-200">
            {t("settings.marketing.saveError")}
          </p>
        )}
      </div>
      {/* 44px touch target around the switch */}
      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center">
        <Switch
          aria-label={t("settings.marketing.switchAria")}
          aria-describedby={hintId}
          checked={optedIn}
          disabled={disabled}
          onCheckedChange={onChange}
        />
      </span>
    </div>
  );
}

function AllowAiCallsRow() {
  const userId = useUserId();
  const [allow, setAllow] = useState<boolean>(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (supabase.rpc as any)("get_my_profile_sensitive_fields").then(
      ({ data, error }: { data: any; error: any }) => {
        if (cancelled) return;
        if (error) {
          toast.error("Couldn't load preference");
          setLoaded(true);
          return;
        }
        const row = Array.isArray(data) ? (data[0] as any) : (data as any);
        setAllow(row?.allow_ai_calls ?? true);
        setLoaded(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const onToggle = async (v: boolean) => {
    if (!userId) return;
    setSaving(true);
    const prev = allow;
    setAllow(v);
    const { error } = await supabase
      .from("profiles")
      .update({ allow_ai_calls: v } as any)
      .eq("id", userId);
    setSaving(false);
    if (error) {
      setAllow(prev);
      toast.error("Couldn't save preference");
    } else {
      toast.success(v ? "We'll call only if you ghost every nudge" : "AI calls turned off");
    }
  };
  // If the user arrived from onboarding (?returnTo=/onboarding?section=phone),
  // scroll & focus this row so the toggle is immediately visible.
  const rowRef = useRef<HTMLDivElement | null>(null);
  const search = Route.useSearch();
  useEffect(() => {
    if (!search?.returnTo) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => {
      rowRef.current?.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "center",
      });
      rowRef.current?.focus?.();
    }, 80);
    return () => window.clearTimeout(t);
  }, [search?.returnTo]);
  return (
    <div
      ref={rowRef}
      id="allow-ai-calls-row"
      tabIndex={-1}
      className="flex items-start justify-between gap-3 px-5 py-4 scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 rounded-xl"
    >
      <div className="flex-1">
        <p className="text-sm font-semibold text-pearl">Let ILWIR call me if I haven't replied</p>
        <p className="mt-1 text-[11px] text-mist">
          A short, warm voice call — only when you've ignored every reminder before kickoff. Helps
          your host plan. You can always tap yes/no in the app instead.
        </p>
      </div>
      <Switch
        checked={allow}
        onCheckedChange={onToggle}
        disabled={!loaded || saving}
        aria-label="Allow AI calls"
      />
    </div>
  );
}

function ChatSystemNotifsRow() {
  const enabled = useChatSystemNotifEnabled();
  return (
    <ToggleRow
      icon={MessageCircle}
      label="Chat status alerts"
      hint="Toast when a host locks, reopens, or ends a session chat. The in-chat audit row always remains."
      checked={enabled}
      state="idle"
      loading={false}
      onChange={(v) => setChatSystemNotifEnabled(v)}
    />
  );
}

function CategoryRow({
  icon: Icon,
  label,
  hint,
  to,
  checked,
  state,
  loading,
  dimmed,
  warning,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  hint: string;
  to?: string;
  checked: boolean;
  state: SaveState;
  loading?: boolean;
  dimmed?: boolean;
  warning?: string;
  onChange: (v: boolean) => void;
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 h-7 w-7 shrink-0 animate-pulse rounded-xl bg-card" />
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
        boxShadow: checked ? "0 0 28px -10px oklch(0.42 0.12 160 / 0.55)" : "0 0 0 0 transparent",
        opacity: dimmed ? 0.55 : 1,
      }}
      transition={{ type: "spring", stiffness: 220, damping: 24 }}
      className="relative flex items-center justify-between gap-3 px-5 py-3.5"
    >
      <AnimatePresence>
        {checked && (
          <motion.span
            initial={{ opacity: 0, scaleY: 0.4 }}
            animate={{ opacity: 1, scaleY: 1 }}
            exit={{ opacity: 0, scaleY: 0.4 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-emerald-glow"
            aria-hidden
          />
        )}
      </AnimatePresence>

      <span className="flex min-w-0 items-start gap-3">
        <motion.span
          whileHover={{ scale: 1.08, rotate: -3 }}
          transition={{ type: "spring", stiffness: 320, damping: 18 }}
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl border ${
            checked ? "border-emerald-glow/40 bg-emerald-glow/10" : "border-border bg-background/60"
          }`}
        >
          <Icon className="h-3.5 w-3.5 text-emerald-glow" />
        </motion.span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="block truncate text-sm text-pearl">{label}</span>
            <SaveBadge state={state} />
          </span>
          <span className="mt-0.5 block text-[11px] leading-snug text-mist">{hint}</span>
          {warning && (
            <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.18em] text-rose-300">
              <AlertTriangle className="h-2.5 w-2.5" /> {warning}
            </span>
          )}
        </span>
      </span>
      <div className="flex items-center gap-2">
        {to && (
          <Link
            to={to}
            search={true}
            params={true}
            aria-label={`Open ${label}`}
            className="grid h-7 w-7 place-items-center rounded-full border border-border bg-background/60 text-mist transition hover:text-pearl hover:border-emerald-glow/40"
          >
            <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" />
          </Link>
        )}
        <Switch
          aria-label={label}
          checked={checked}
          disabled={state === "saving"}
          onCheckedChange={onChange}
        />
      </div>
    </motion.div>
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
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  checked: boolean;
  loading?: boolean;
  state: SaveState;
  onChange: (v: boolean) => void;
}) {
  if (loading) {
    return (
      <div className="flex items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 h-7 w-7 shrink-0 animate-pulse rounded-xl bg-card" />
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
        boxShadow: checked ? "0 0 28px -10px oklch(0.42 0.12 160 / 0.6)" : "0 0 0 0 transparent",
      }}
      transition={{ type: "spring", stiffness: 220, damping: 24 }}
      className="relative flex items-center justify-between gap-3 px-5 py-3.5"
    >
      <AnimatePresence>
        {checked && (
          <motion.span
            initial={{ opacity: 0, scaleY: 0.4 }}
            animate={{ opacity: 1, scaleY: 1 }}
            exit={{ opacity: 0, scaleY: 0.4 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-emerald-glow"
            aria-hidden
          />
        )}
      </AnimatePresence>
      <span className="flex min-w-0 items-start gap-3">
        <motion.span
          whileHover={{ scale: 1.08, rotate: -3 }}
          transition={{ type: "spring", stiffness: 320, damping: 18 }}
          className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-xl border ${
            checked ? "border-emerald-glow/40 bg-emerald-glow/10" : "border-border bg-background/60"
          }`}
        >
          <Icon className="h-3.5 w-3.5 text-emerald-glow" />
        </motion.span>
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="block truncate text-sm text-pearl">{label}</span>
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

function TestPushRow() {
  const push = usePushState();
  const [sending, setSending] = useState(false);
  const [registering, setRegistering] = useState(false);
  const sendTestPushFn = useServerFn(sendTestPushToSelf);

  async function enableAndRegister() {
    if (!push.supported) {
      toast.error("This browser doesn't support notifications");
      return;
    }
    if (!push.retryable) {
      toast.error("Push setup needs configuration", {
        description: push.errorMessage ?? "Retry will work after notification setup is corrected.",
      });
      return;
    }
    setRegistering(true);
    try {
      const perm = await requestPushPermission();
      if (perm === "granted") {
        // Re-runs the FCM register flow → getDeviceToken → persistToken (upsert fcm_tokens).
        const tok = await getDeviceToken();
        if (tok) {
          toast.success("Push enabled · device registered");
          track("settings.push_enabled", {});
        } else {
          toast.warning("Permission granted but token registration failed. Try again.");
        }
      } else if (perm === "denied") {
        toast.error("Permission denied — enable it in browser settings, then tap Re-register.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't enable push");
    } finally {
      setRegistering(false);
    }
  }

  async function reRegister() {
    if (!push.retryable) {
      toast.error("Push setup needs configuration", {
        description: push.errorMessage ?? "Retry will work after notification setup is corrected.",
      });
      return;
    }
    setRegistering(true);
    try {
      // Force a fresh token even if cached, then persist.
      await unregisterDevice();
      const tok = await reRegisterDevice();
      if (tok) toast.success("Device re-registered");
      else toast.error("Re-register failed. Check browser permission.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Re-register failed");
    } finally {
      setRegistering(false);
    }
  }

  async function sendTest() {
    if (!push.enabled) {
      await enableAndRegister();
      return;
    }
    setSending(true);
    try {
      // Ensure a device token exists on the server before the push fires,
      // otherwise notifyUser has nowhere to send.
      await getDeviceToken();
      const r = await sendTestPushFn({});
      if (r.ok && r.pushed > 0) {
        toast.success(`Test push delivered to ${r.pushed} device${r.pushed === 1 ? "" : "s"}`, {
          description: "Lock your screen — it should still arrive out-of-app.",
        });
        track("settings.test_notification_sent", { pushed: r.pushed });
      } else if (r.reason === "no_devices_registered" || r.tokens === 0) {
        toast.error("No device registered yet", {
          description: "Tap Re-register device, then try again.",
        });
      } else {
        toast.error("Test push failed", {
          description: r.reason ?? "Check /admin/errors for details.",
        });
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send");
    } finally {
      setSending(false);
    }
  }

  const status = push.permission;
  const statusLabel = !push.supported
    ? "Unavailable on this device"
    : status === "denied"
      ? "Blocked — enable in browser settings"
      : push.enabled
        ? "Permission granted · device registered"
        : push.setupIncomplete
          ? push.retryable
            ? "Permission granted · device registration incomplete"
            : "Permission granted · notification setup needs configuration"
          : "Permission not requested yet";

  const statusColor = push.enabled
    ? "text-emerald-glow"
    : status === "denied" || !push.supported
      ? "text-rose-300"
      : push.setupIncomplete
        ? "text-amber-300"
        : "text-mist";

  if (!push.mounted) return null;

  return (
    <div className="px-5 py-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-mist">
          Preview a notification and re-register this device with our push server.
        </p>
        <span className={`text-[9px] font-bold uppercase tracking-[0.2em] ${statusColor}`}>
          {status}
        </span>
      </div>
      <p className="text-[11px] text-mist/80">{statusLabel}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <motion.button
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={sendTest}
          disabled={
            sending ||
            registering ||
            !push.supported ||
            status === "denied" ||
            (push.setupIncomplete && !push.retryable)
          }
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-full border border-emerald-glow/40 bg-emerald-glow/15 px-4 py-2.5 text-sm font-semibold text-pearl shadow-[0_0_22px_-8px_var(--emerald-glow)] transition disabled:opacity-50"
        >
          {sending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {push.enabled ? "Send test notification" : "Allow & register device"}
        </motion.button>
        {status === "granted" && (
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={reRegister}
            disabled={registering || !push.retryable}
            className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card/60 px-4 py-2.5 text-sm font-semibold text-mist hover:text-pearl disabled:opacity-50"
          >
            {registering && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Re-register
          </motion.button>
        )}
      </div>
    </div>
  );
}
