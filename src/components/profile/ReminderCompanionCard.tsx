/**
 * ILWIR Companion — premium reminder card.
 *
 * Phase A (visual + UX): replaces the old "Daily reminder" settings form.
 * - Glassmorphism hero with glowing orb + status + next-nudge countdown
 * - Derived AI-insight chip (purely client-side signals; no AI call)
 * - 4 reminder personalities (Gentle / Focused / Competitive / Spiritual)
 *   stored in localStorage. Server-side notification copy wiring is Phase B.
 * - Simplified default controls + Advanced Controls collapsible
 *
 * Renames applied here (UX clarity):
 *   "Daily reminder"          → "ILWIR Companion"
 *   "Frequency"               → "Reminder rhythm"
 *   "Reward expiry alert"     → "XP reward reminder"
 *   "Delivery channel"        → "How should ILWIR remind you?"
 *   "Session check-in"        → "Session Momentum"
 *   "Prayer reminder"         → "Prayer Companion"
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bell, Calendar, ChevronDown, Loader2, Wand2, Moon, Compass, Flame, Heart, Brain, History, CheckCircle2, MinusCircle } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth";
import { updateReminderSettings, fetchReminderEvents } from "@/lib/profile.functions";
import { callServerFnWithRetry } from "@/lib/serverfn-client";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";
import { getMyCompanionSnapshot } from "@/lib/companion.functions";
import { CompanionSnapshotNote } from "@/components/profile/CompanionSnapshotNote";

type Personality = "gentle" | "focused" | "competitive" | "spiritual";

// Mirrors the cron's copy bank in send_weekly_plan_reminders(). Keep in sync —
// this is what the preview panel renders so users see the exact notification.
const NOTIF_COPY: Record<Personality, { title: string; body: string }> = {
  gentle: {
    title: "Your week of identity awaits",
    body: "A calm nudge — tick off one Sport or Deen mission to keep your rhythm.",
  },
  focused: {
    title: "Two missions. Pick one.",
    body: "Open ILWIR, choose your sharpest mission, and start the timer.",
  },
  competitive: {
    title: "Streak alive — protect it",
    body: "Today is the difference between a 3-week and a 4-week run. Tick one mission now.",
  },
  spiritual: {
    title: "Train with ikhlas",
    body: "Allah sees the effort behind the rep. A small action today = barakah for the week.",
  },
};
const INACTIVE_COPY = {
  title: "We saved your spot",
  body: "No pressure — open ILWIR when you're ready. One small action restarts the week.",
};

const PERSONALITIES: Array<{
  key: Personality;
  label: string;
  blurb: string;
  sample: string;
  Icon: React.ComponentType<{ className?: string }>;
  tone: "emerald" | "gold";
}> = [
  {
    key: "gentle",
    label: "Gentle",
    blurb: "Calm nudges, low pressure.",
    sample: "A small intention today goes far. Begin when ready.",
    Icon: Heart,
    tone: "emerald",
  },
  {
    key: "focused",
    label: "Focused",
    blurb: "Direct, distraction-free.",
    sample: "Two missions today. Choose one. Start the timer.",
    Icon: Compass,
    tone: "emerald",
  },
  {
    key: "competitive",
    label: "Competitive",
    blurb: "Sharp, momentum-driven.",
    sample: "Streak alive. Don't let today be the break.",
    Icon: Flame,
    tone: "gold",
  },
  {
    key: "spiritual",
    label: "Spiritual",
    blurb: "Faith-first, grounded.",
    sample: "Train with ikhlas. Allah sees the effort behind the rep.",
    Icon: Moon,
    tone: "gold",
  },
];

const PERSONALITY_LS_KEY = "ilwir.companion.personality";

function loadPersonality(): Personality {
  if (typeof window === "undefined") return "gentle";
  try {
    const v = window.localStorage.getItem(PERSONALITY_LS_KEY);
    if (v === "gentle" || v === "focused" || v === "competitive" || v === "spiritual") return v;
  } catch {
    /* storage unavailable */
  }
  return "gentle";
}

export function ReminderCompanionCard({
  profile,
  weeklyProgress, // { done, total } — used to derive the insight chip
}: {
  profile: any;
  weeklyProgress?: { done: number; total: number } | null;
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const qc = useQueryClient();
  // 026 T044: the actor's own snapshot. Keyed by user id (T046's rule) and
  // enabled only once auth has resolved, so a signed-out paint never fires it.
  const snapshotQuery = useQuery({
    queryKey: ["companion", "snapshot", user?.id],
    queryFn: () => getMyCompanionSnapshot(),
    enabled: !!user?.id,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const fn = useServerFn(updateReminderSettings);
  const reduced = useReducedMotion();

  // Auto-detected browser timezone is used as the source of truth UNLESS the
  // user has previously overridden it in Advanced Controls.
  const browserTz =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";

  // Mount gate + 30s ticker, so SSR + initial hydration don't disagree on
  // dynamic countdown text.
  const [mounted, setMounted] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    setMounted(true);
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // Settings state (mirrors profile row; saved as a single mutation)
  const [enabled, setEnabled] = useState<boolean>(profile?.reminders_enabled ?? true);
  const [time, setTime] = useState<string>(profile?.reminder_time?.slice(0, 5) ?? "09:00");
  const [frequency, setFrequency] = useState<"daily" | "once">(
    profile?.reminder_frequency ?? "daily",
  );
  const [tz, setTz] = useState<string>(profile?.reminder_timezone ?? browserTz);
  const [expiryDays, setExpiryDays] = useState<number>(profile?.expiry_alert_days ?? 7);
  const [expiryAlertsEnabled, setExpiryAlertsEnabled] = useState<boolean>(
    profile?.reward_expiry_alerts_enabled ?? true,
  );
  const [expiryChannel, setExpiryChannel] = useState<"in_app" | "email" | "push">(
    profile?.expiry_alert_channel ?? "in_app",
  );
  const [prayerOn, setPrayerOn] = useState<boolean>(profile?.prayer_reminders_enabled ?? true);
  const [checkinOn, setCheckinOn] = useState<boolean>(profile?.checkin_reminders_enabled ?? true);
  const [inactivityDays, setInactivityDays] = useState<number>(
    profile?.inactivity_pause_days ?? 14,
  );

  // Personality: DB is source of truth; localStorage is a legacy fallback for
  // accounts that picked one before Phase B persistence shipped.
  const [personality, setPersonality] = useState<Personality>(
    (profile?.reminder_personality as Personality) ?? "gentle",
  );
  useEffect(() => {
    if (profile?.reminder_personality) return; // DB wins once set
    setPersonality(loadPersonality());
  }, [profile?.reminder_personality]);
  const choosePersonality = (p: Personality) => {
    setPersonality(p);
    try {
      window.localStorage.setItem(PERSONALITY_LS_KEY, p);
    } catch {
      /* */
    }
  };
  const activePersonality = PERSONALITIES.find((p) => p.key === personality) ?? PERSONALITIES[0];

  // Hydrate when the profile loads or changes.
  useEffect(() => {
    if (!profile) return;
    setEnabled(profile.reminders_enabled ?? true);
    setTime(profile.reminder_time?.slice(0, 5) ?? "09:00");
    setFrequency(profile.reminder_frequency ?? "daily");
    setTz(profile.reminder_timezone ?? browserTz);
    setExpiryDays(profile.expiry_alert_days ?? 7);
    setExpiryAlertsEnabled(profile.reward_expiry_alerts_enabled ?? true);
    setExpiryChannel(profile.expiry_alert_channel ?? "in_app");
    setPrayerOn(profile.prayer_reminders_enabled ?? true);
    setCheckinOn(profile.checkin_reminders_enabled ?? true);
    setInactivityDays(profile.inactivity_pause_days ?? 14);
    if (profile.reminder_personality) setPersonality(profile.reminder_personality as Personality);
  }, [profile, browserTz]);

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  // Audit log query — only fetched once the user opens the panel.
  const reminderEventsFn = useServerFn(fetchReminderEvents);
  const auditQuery = useQuery({
    queryKey: ["reminder-events", user?.id],
    queryFn: () =>
      callServerFnWithRetry<any>("fetchReminderEvents", () => reminderEventsFn(), {
        fallback: {
          events: [],
          error: "Reminder history temporarily unavailable.",
          fallback: true as const,
        },
        maxRetries: 2,
      }),
    enabled: !!user?.id && auditOpen,
    staleTime: 30_000,
  });

  // Is the user currently considered inactive? Drives the preview panel
  // so it shows the softened wording when relevant.
  const isInactive = useMemo(() => {
    const la = profile?.last_activity_at;
    if (!la) return false;
    const lastMs = Date.parse(la);
    if (!Number.isFinite(lastMs)) return false;
    return Date.now() - lastMs > inactivityDays * 86400_000;
  }, [profile?.last_activity_at, inactivityDays]);

  const previewCopy = isInactive ? INACTIVE_COPY : NOTIF_COPY[personality];

  const save = useMutation({
    mutationFn: () =>
      callServerFnWithRetry<any>(
        "updateReminderSettings",
        () =>
          fn({
            data: {
              reminder_time: time,
              reminder_timezone: tz,
              reminders_enabled: enabled,
              reminder_frequency: frequency,
              expiry_alert_days: expiryDays,
              reward_expiry_alerts_enabled: expiryAlertsEnabled,
              expiry_alert_channel: expiryChannel,
              prayer_reminders_enabled: prayerOn,
              checkin_reminders_enabled: checkinOn,
              reminder_personality: personality,
              inactivity_pause_days: inactivityDays,
            },
          }),
        {
          fallback: {
            ok: false,
            error: "Companion settings temporarily unavailable.",
            fallback: true as const,
          },
          maxRetries: 2,
        },
      ),
    onSuccess: (r: any) => {
      if (r?.ok === false) toast.error(r.error ?? "Could not save");
      else {
        toast.success("Companion updated");
        setNowTick(Date.now());
        qc.invalidateQueries({ queryKey: ["identity", user?.id] });
      }
    },
    onError: () => toast.error("Could not save"),
  });

  // Timezone shortlist for the advanced selector.
  const tzOptions = useMemo(() => {
    const base = [
      "UTC",
      "Asia/Kuala_Lumpur",
      "Asia/Singapore",
      "Asia/Jakarta",
      "Asia/Dubai",
      "Asia/Karachi",
      "Asia/Riyadh",
      "Asia/Istanbul",
      "Europe/London",
      "Europe/Paris",
      "America/New_York",
      "America/Los_Angeles",
      "Australia/Sydney",
    ];
    if (browserTz && !base.includes(browserTz)) base.unshift(browserTz);
    return base;
  }, [browserTz]);

  // Next-reminder computation (DST-correct, two-step offset refinement).
  const nextReminder = useMemo(() => {
    if (!enabled) return null;
    const m = /^(\d{2}):(\d{2})$/.exec(time);
    if (!m) return null;
    const targetH = +m[1],
      targetMin = +m[2];

    const tzOffsetMin = (ms: number, zone: string): number | null => {
      try {
        const parts = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone,
          hour12: false,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).formatToParts(new Date(ms));
        const get = (t: string) => +(parts.find((p) => p.type === t)?.value ?? "0");
        const asUtc = Date.UTC(
          get("year"),
          get("month") - 1,
          get("day"),
          get("hour"),
          get("minute"),
          get("second"),
        );
        return Math.round((asUtc - ms) / 60000);
      } catch {
        return null;
      }
    };

    let parts: Intl.DateTimeFormatPart[];
    try {
      parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        hour12: false,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).formatToParts(new Date(nowTick));
    } catch {
      return null;
    }
    const get = (t: string) => +(parts.find((p) => p.type === t)?.value ?? "0");
    const y = get("year"),
      mo = get("month"),
      d = get("day");
    const h = get("hour"),
      mi = get("minute");
    const localMins = h * 60 + mi;
    const targetMins = targetH * 60 + targetMin;

    const buildTrigger = (addDays: number): number => {
      const naive = Date.UTC(y, mo - 1, d + addDays, targetH, targetMin);
      const off1 = tzOffsetMin(naive, tz) ?? 0;
      const guess = naive - off1 * 60000;
      const off2 = tzOffsetMin(guess, tz) ?? off1;
      return naive - off2 * 60000;
    };

    let triggerMs = buildTrigger(localMins >= targetMins ? 1 : 0);

    if (frequency === "once") {
      const tParts = new Intl.DateTimeFormat("en-GB", {
        timeZone: tz,
        weekday: "short",
      }).formatToParts(new Date(triggerMs));
      const wd = tParts.find((p) => p.type === "weekday")?.value ?? "Mon";
      const map: Record<string, number> = {
        Mon: 1,
        Tue: 2,
        Wed: 3,
        Thu: 4,
        Fri: 5,
        Sat: 6,
        Sun: 7,
      };
      const wIdx = map[wd] ?? 1;
      const daysToMon = wIdx === 1 ? 0 : 8 - wIdx;
      if (daysToMon > 0) triggerMs = buildTrigger((localMins >= targetMins ? 1 : 0) + daysToMon);
    }

    const dateStr = new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(triggerMs));
    const diffMs = triggerMs - nowTick;
    const totalMins = Math.max(0, Math.round(diffMs / 60_000));
    const days = Math.floor(totalMins / 1440);
    const hrs = Math.floor((totalMins % 1440) / 60);
    const mins = totalMins % 60;
    const shortLabel = days > 0 ? `${days}d ${hrs}h` : hrs >= 1 ? `${hrs}h ${mins}m` : `${mins}m`;
    return { dateStr, shortLabel, days, hrs, mins };
  }, [enabled, time, tz, frequency, nowTick]);

  // Derived AI-insight chip — purely client-side signals.
  const insight = useMemo(() => {
    if (!mounted) return null;
    const hour = new Date(nowTick).getHours();
    const wp = weeklyProgress;
    // Order: high-signal cues first.
    if (wp && wp.total > 0 && wp.done >= wp.total) return "Full week complete — carry it forward.";
    if (wp && wp.total > 0 && wp.done >= wp.total - 1)
      return "One mission from the weekly milestone.";
    if (wp && wp.total > 0 && wp.done >= Math.ceil(wp.total / 2)) return "Momentum is rising.";
    if (hour >= 4 && hour < 7) return "Best after Fajr — quiet, undistracted.";
    if (hour >= 7 && hour < 11) return "Morning clarity — pick the hardest mission first.";
    if (hour >= 11 && hour < 15) return "Midday reset — small action beats no action.";
    if (hour >= 15 && hour < 18) return "Workrate > hype.";
    if (hour >= 18 && hour < 21) return "Train with ikhlas. Allah sees consistency.";
    return "Most consistent at night — finish strong.";
  }, [mounted, nowTick, weeklyProgress?.done, weeklyProgress?.total]);

  // Defer tz suffix until mount to avoid SSR/client hydration mismatch
  // (server has no Intl tz; client resolves to e.g. Asia/Kuala_Lumpur).
  const statusLine = !enabled
    ? "Paused — toggle on to schedule your next nudge."
    : nextReminder
      ? `In-app · ${frequency === "once" ? "Weekly" : "Daily"} · ${time}${mounted ? ` · ${tz}` : ""}`
      : "In-app reminder active — adjust your time below.";

  return (
    <section className="mx-5 mt-6">
      {/* ===== Header ===== */}
      <div className="mb-2 flex items-end justify-between gap-2 px-1">
        <div>
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-emerald-glow" />
            <h2 className="font-display text-lg font-bold text-pearl">ILWIR Companion</h2>
            <span className="rounded-full border border-emerald-glow/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              In-app
            </span>
          </div>
          <p className="mt-1 text-[11px] text-mist">
            Stay consistent in sport and deen — without pressure.
          </p>
        </div>
      </div>

      <CompanionSnapshotNote
        view={snapshotQuery.data}
        loading={snapshotQuery.isLoading}
      />

      {/* ===== Hero card ===== */}
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={reduced ? undefined : { opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[28px] border border-border/70 bg-card/70 p-5 backdrop-blur-md shadow-depth-2"
      >
        {/* top hairline */}
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-glow/60 to-transparent" />
        {/* gold prestige hairline on the right edge */}
        <div className="pointer-events-none absolute inset-y-6 right-0 w-px bg-gradient-to-b from-transparent via-gold/30 to-transparent" />

        <div className="flex items-start gap-4">
          {/* Glowing orb — pulse only when active + motion allowed */}
          <CompanionOrb active={enabled} reduced={!!reduced} />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em]",
                  enabled
                    ? "border border-emerald-glow/40 bg-emerald-core/15 text-emerald-glow"
                    : "border border-border bg-background/60 text-mist",
                )}
              >
                {enabled ? "Active" : "Paused"}
              </span>
              <span
                className="text-[10px] uppercase tracking-[0.22em] text-mist"
                suppressHydrationWarning
              >
                tz auto · {mounted ? browserTz : "—"}
              </span>
            </div>

            <p className="mt-2 font-display text-base font-bold text-pearl">
              {enabled && mounted && nextReminder ? (
                <>
                  Next nudge in <span className="text-emerald-glow">{nextReminder.shortLabel}</span>
                </>
              ) : enabled ? (
                "Companion ready"
              ) : (
                "Companion paused"
              )}
            </p>
            <p className="mt-0.5 text-[11px] text-mist">{statusLine}</p>
            {enabled && mounted && nextReminder && (
              <p className="mt-1 text-[10px] uppercase tracking-[0.22em] text-mist/80">
                {nextReminder.dateStr}
              </p>
            )}

            {/* Insight chip — rotating w/ derived text */}
            {insight && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={insight}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: reduced ? 0.15 : 0.45 }}
                  className="mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-glow/30 bg-emerald-core/10 px-2.5 py-1"
                >
                  <DiamondIcon className="h-3 w-3 shrink-0 text-emerald-glow" />
                  <span className="truncate text-[11px] text-pearl/85">{insight}</span>
                </motion.div>
              </AnimatePresence>
            )}
          </div>

          {/* Master toggle */}
          <MasterToggle enabled={enabled} onToggle={() => setEnabled((e) => !e)} />
        </div>

        {/* ===== Default controls ===== */}
        <div className="mt-5 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[10px] uppercase tracking-[0.22em] text-mist">
              Reminder time
            </span>
            <input
              type="time"
              value={time}
              disabled={!enabled}
              onChange={(e) => setTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-sm text-pearl disabled:opacity-50"
            />
          </label>
          <div className="block">
            <span className="block text-[10px] uppercase tracking-[0.22em] text-mist">
              Reminder rhythm
            </span>
            <div className="mt-1 inline-flex w-full overflow-hidden rounded-xl border border-border bg-background/60">
              {(["daily", "once"] as const).map((opt) => (
                <button
                  type="button"
                  key={opt}
                  disabled={!enabled}
                  onClick={() => setFrequency(opt)}
                  className={cn(
                    "flex-1 py-2 text-[12px] font-display font-semibold uppercase tracking-[0.18em] transition disabled:opacity-50",
                    frequency === opt
                      ? "bg-emerald-core/25 text-emerald-glow"
                      : "text-mist hover:text-pearl",
                  )}
                  aria-pressed={frequency === opt}
                >
                  {opt === "daily" ? "Daily" : "Weekly"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ===== Personalities ===== */}
        <div className="mt-5">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-[10px] uppercase tracking-[0.28em] text-mist">
              Reminder personality
            </span>
            <span className="text-[10px] text-mist">{activePersonality.blurb}</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PERSONALITIES.map((p) => {
              const active = p.key === personality;
              const goldish = p.tone === "gold";
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => choosePersonality(p.key)}
                  className={cn(
                    "group relative flex items-center gap-2 rounded-2xl border px-3 py-2 text-left transition",
                    active
                      ? goldish
                        ? "border-gold/60 bg-gold/15 shadow-[0_0_18px_oklch(var(--gold)/0.25)]"
                        : "border-emerald-glow/60 bg-emerald-core/20 shadow-emerald-soft"
                      : "border-border bg-background/40 hover:border-border/80",
                  )}
                  aria-pressed={active}
                >
                  <div
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-lg",
                      goldish ? "bg-gold/15 text-gold" : "bg-emerald-core/15 text-emerald-glow",
                    )}
                  >
                    <p.Icon className="h-3.5 w-3.5" />
                  </div>
                  <span className="truncate font-display text-[12px] font-semibold text-pearl">
                    {p.label}
                  </span>
                </button>
              );
            })}
          </div>
          {/* Sample preview line — reflects the chosen personality. */}
          <motion.div
            key={activePersonality.key}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.35 }}
            className="mt-2 flex items-start gap-2 rounded-xl border border-border/60 bg-background/40 px-3 py-2"
          >
            <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
            <p className="text-[11px] leading-relaxed text-pearl/80">
              <span className="font-bold uppercase tracking-[0.18em] text-emerald-glow">
                Preview ·{" "}
              </span>
              {activePersonality.sample}
            </p>
          </motion.div>
        </div>

        {/* ===== Per-channel toggles ===== */}
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <ChannelToggle
            Icon={DiamondIcon}
            tone="emerald"
            label="Prayer Companion"
            sub="Gentle nudge at your reminder time."
            value={prayerOn}
            disabled={!enabled}
            onToggle={() => setPrayerOn((v) => !v)}
          />
          <ChannelToggle
            Icon={Calendar}
            tone="gold"
            label="Session Momentum"
            sub="Soft nudge before sessions you joined."
            value={checkinOn}
            disabled={!enabled}
            onToggle={() => setCheckinOn((v) => !v)}
          />
        </div>

        {/* ===== Advanced collapsible ===== */}
        <div className="mt-5 rounded-2xl border border-border/70 bg-background/30">
          <button
            type="button"
            onClick={() => setAdvancedOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
            aria-expanded={advancedOpen}
          >
            <span className="font-display text-[11px] uppercase tracking-[0.24em] text-mist">
              Advanced Controls
            </span>
            <motion.span
              animate={{ rotate: advancedOpen ? 180 : 0 }}
              transition={{ duration: reduced ? 0 : 0.2 }}
              className="text-mist"
            >
              <ChevronDown className="h-4 w-4" />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {advancedOpen && (
              <motion.div
                key="advanced"
                initial={reduced ? { height: 0, opacity: 0 } : { height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={reduced ? { height: 0, opacity: 0 } : { height: 0, opacity: 0 }}
                transition={{
                  duration: reduced ? 0 : 0.25,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="overflow-hidden"
              >
                <div className="space-y-4 border-t border-border/70 p-4">
                  {/* Timezone override */}
                  <label className="block">
                    <span className="block text-[10px] uppercase tracking-[0.22em] text-mist">
                      Timezone (override)
                    </span>
                    <select
                      value={tz}
                      disabled={!enabled}
                      onChange={(e) => setTz(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border bg-background/60 px-2 py-2 text-sm text-pearl disabled:opacity-50"
                    >
                      {tzOptions.map((z) => (
                        <option key={z} value={z}>
                          {z}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Inactivity pause threshold */}
                  <label className="block">
                    <span className="block text-[10px] uppercase tracking-[0.22em] text-mist">
                      Soften wording after inactivity
                    </span>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={inactivityDays}
                        disabled={!enabled}
                        onChange={(e) =>
                          setInactivityDays(Math.max(1, Math.min(90, +e.target.value || 14)))
                        }
                        className="w-full rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-sm text-pearl disabled:opacity-50"
                      />
                      <span className="text-[11px] text-mist whitespace-nowrap">{t("profile.reminder.daysQuiet")}</span>
                    </div>
                    <p className="mt-1 text-[10px] text-mist">
                      After this many days without activity, nudges become calmer — no streak
                      pressure.
                    </p>
                  </label>

                  {/* XP reward reminder */}
                  <div className="rounded-2xl border border-border/70 bg-background/40 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-semibold text-pearl">
                          XP reward reminder
                        </p>
                        <p className="text-[11px] text-mist">
                          In-app heads-up before an unlocked code expires.
                        </p>
                      </div>
                      <MasterToggle
                        enabled={expiryAlertsEnabled}
                        onToggle={() => setExpiryAlertsEnabled((v) => !v)}
                        tone="gold"
                        size="sm"
                      />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="block text-[10px] uppercase tracking-[0.22em] text-mist">
                          Lead time
                        </span>
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={60}
                            value={expiryDays}
                            disabled={!expiryAlertsEnabled}
                            onChange={(e) =>
                              setExpiryDays(Math.max(1, Math.min(60, +e.target.value || 1)))
                            }
                            className="w-full rounded-xl border border-border bg-background/60 px-3 py-2 font-mono text-sm text-pearl disabled:opacity-50"
                          />
                          <span className="text-[11px] text-mist">{t("profile.reminder.days")}</span>
                        </div>
                      </label>
                      <label className="block">
                        <span className="block text-[10px] uppercase tracking-[0.22em] text-mist">
                          How should ILWIR remind you?
                        </span>
                        <select
                          value={expiryChannel}
                          disabled={!expiryAlertsEnabled}
                          onChange={(e) =>
                            setExpiryChannel(e.target.value as "in_app" | "email" | "push")
                          }
                          className="mt-1 w-full rounded-xl border border-border bg-background/60 px-2 py-2 text-sm text-pearl disabled:opacity-50"
                        >
                      <option value="in_app">{t("profile.reminder.inAppOnly")}</option>
                        </select>
                      </label>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ===== Reminder preview ===== */}
        <div className="mt-5 rounded-2xl border border-border bg-card/90 p-4 shadow-[var(--shadow-1)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="h-3.5 w-3.5 text-emerald-glow" />
              <span className="font-display text-[10px] font-bold uppercase tracking-[0.24em] text-mist">
                Preview · what will land
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
                {isInactive ? "Softened (inactive)" : activePersonality.label}
              </span>
              <button
                type="button"
                onClick={() => {
                  toast.success(previewCopy.title, { description: previewCopy.body });
                }}
                className="cursor-pointer rounded-full border border-emerald-core/50 bg-emerald-core/15 px-2.5 py-1 text-[10px] font-bold text-emerald-glow transition hover:bg-emerald-core/25"
              >
                Send test nudge
              </button>
            </div>
          </div>
          <AnimatePresence mode="wait">
            <motion.div
              key={`${personality}-${isInactive ? "soft" : "live"}`}
              initial={reduced ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : 0.3 }}
              className="mt-3 rounded-xl border border-border/60 bg-background/70 p-3 shadow-depth-1"
            >
              <p className="font-display text-sm font-bold text-pearl">{previewCopy.title}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-mist">{previewCopy.body}</p>
            </motion.div>
          </AnimatePresence>
          <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-mist">
            <span className="uppercase tracking-[0.18em] text-mist">{t("profile.reminder.nextScheduled")}</span>
            <span className="font-mono text-pearl">
              {!enabled ? "Paused" : mounted && nextReminder ? nextReminder.dateStr : "—"}
            </span>
          </div>
        </div>

        {/* ===== Audit log ===== */}
        <div className="mt-4 rounded-2xl border border-border/70 bg-background/30">
          <button
            type="button"
            onClick={() => setAuditOpen((o) => !o)}
            aria-expanded={auditOpen}
            className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
          >
            <span className="flex items-center gap-2 font-display text-[11px] uppercase tracking-[0.24em] text-mist">
          <History className="h-3.5 w-3.5" /> {t("profile.reminder.notificationsHistory")}
            </span>
            <motion.span
              animate={{ rotate: auditOpen ? 180 : 0 }}
              transition={{ duration: reduced ? 0 : 0.2 }}
              className="text-mist"
            >
              <ChevronDown className="h-4 w-4" />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {auditOpen && (
              <motion.div
                key="audit"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{
                  duration: reduced ? 0 : 0.25,
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="overflow-hidden"
              >
                <div className="border-t border-border/70 p-3">
                  <AuditList
                    loading={auditQuery.isLoading}
                    events={(auditQuery.data as any)?.events ?? []}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ===== Save ===== */}
        <button
          onClick={() => save.mutate()}
          disabled={save.isPending}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-emerald px-4 py-3 font-display text-xs font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft transition active:scale-[0.99] disabled:opacity-60"
        >
          {save.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Bell className="h-3.5 w-3.5" />
          )}
          {save.isPending ? t("profile.status.saving") : t("profile.action.saveCompanion")}
        </button>
      </motion.div>
    </section>
  );
}

// ─────────────────────────── helpers ───────────────────────────

function CompanionOrb({ active, reduced }: { active: boolean; reduced: boolean }) {
  return (
    <div className="relative grid h-14 w-14 shrink-0 place-items-center">
      {/* Outer halo — static per motion policy */}
      {active && (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full"
          style={{ boxShadow: "0 0 28px 6px oklch(var(--emerald-glow) / 0.5)" }}
        />
      )}
      {/* Core orb */}
      <div
        className={cn(
          "relative grid h-12 w-12 place-items-center rounded-full",
          active
            ? "bg-gradient-emerald shadow-emerald-soft"
            : "bg-background/60 border border-border",
        )}
      >
        <Bell className={cn("h-5 w-5", active ? "text-onyx" : "text-mist")} />
      </div>
    </div>
  );
}

function MasterToggle({
  enabled,
  onToggle,
  tone = "emerald",
  size = "md",
}: {
  enabled: boolean;
  onToggle: () => void;
  tone?: "emerald" | "gold";
  size?: "md" | "sm";
}) {
  const dim = size === "sm";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={enabled}
      className={cn(
        "relative shrink-0 rounded-full border transition",
        dim ? "h-6 w-11" : "h-7 w-12",
        enabled
          ? tone === "gold"
            ? "border-gold/60 bg-gold/30"
            : "border-emerald-glow bg-emerald-core/40"
          : "border-border bg-background/60",
      )}
    >
      <span
        className={cn(
          "absolute top-0.5 rounded-full bg-pearl transition-all",
          dim ? "h-4 w-4" : "h-5 w-5",
          enabled ? (dim ? "left-6" : "left-6") : "left-0.5",
        )}
      />
    </button>
  );
}

function ChannelToggle({
  Icon,
  tone,
  label,
  sub,
  value,
  disabled,
  onToggle,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  tone: "emerald" | "gold";
  label: string;
  sub: string;
  value: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-2xl border bg-background/40 px-3 py-3",
        value ? (tone === "gold" ? "border-gold/40" : "border-emerald-glow/40") : "border-border",
      )}
    >
      <div
        className={cn(
          "grid h-9 w-9 shrink-0 place-items-center rounded-xl",
          tone === "gold" ? "bg-gold/15 text-gold" : "bg-emerald-core/15 text-emerald-glow",
        )}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-semibold text-pearl">{label}</p>
        <p className="truncate text-[11px] text-mist">{sub}</p>
      </div>
      <MasterToggle enabled={value} onToggle={onToggle} tone={tone} size="sm" />
    </div>
  );
}

// ─────────────────────────── Audit log ───────────────────────────

const REASON_LABELS: Record<string, string> = {
  delivered: "Delivered",
  prayer_window: "Skipped — prayer window",
  inactive: "Softened — inactive",
  week_complete: "Skipped — week complete",
  frequency_cap: "Skipped — already sent this week",
  duplicate_day: "Skipped — already nudged today",
};

function fmtWhen(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function AuditList({
  loading,
  events,
}: {
  loading: boolean;
  events: Array<{
    id: string;
    evaluated_at: string;
    status: "sent" | "skipped";
    reason: string;
    personality: string | null;
    title: string | null;
    body: string | null;
    next_scheduled_at: string | null;
  }>;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 px-1 py-3 text-[11px] text-mist">
        <Loader2 className="h-3 w-3 animate-spin" /> Loading recent events…
      </div>
    );
  }
  if (!events.length) {
    return (
      <p className="px-1 py-3 text-[11px] text-mist">
        No reminder events logged yet. As soon as your Companion runs, you'll see sends and skipped
        reasons here.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border/60">
      {events.map((e) => {
        const sent = e.status === "sent";
        return (
          <li key={e.id} className="flex items-start gap-3 px-1 py-2.5">
            <span
              className={cn(
                "mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full",
                sent ? "bg-emerald-core/20 text-emerald-glow" : "bg-background/60 text-mist",
              )}
            >
              {sent ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <MinusCircle className="h-3.5 w-3.5" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="truncate font-display text-[12px] font-semibold text-pearl">
                  {sent ? (e.title ?? "Reminder sent") : (REASON_LABELS[e.reason] ?? "Skipped")}
                </p>
                <span className="shrink-0 text-[10px] uppercase tracking-[0.18em] text-mist">
                  {fmtWhen(e.evaluated_at)}
                </span>
              </div>
              {sent && e.body && (
                <p className="mt-0.5 line-clamp-2 text-[11px] text-mist">{e.body}</p>
              )}
              <div className="mt-1 flex items-center gap-2 text-[10px] text-mist">
                {e.personality && (
                  <span className="rounded-full border border-border/60 bg-background/40 px-2 py-0.5 uppercase tracking-[0.18em]">
                    {e.personality}
                  </span>
                )}
                {e.next_scheduled_at && (
                  <span className="truncate">Next: {fmtWhen(e.next_scheduled_at)}</span>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
