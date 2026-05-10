import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  getDeenFeed,
  togglePrayer,
  toggleDuaBookmark,
  updateDeenSettings,
} from "@/lib/deen.functions";
import { prayers as PRAYER_META } from "@/lib/mock";
import { useApp } from "@/lib/store";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import {
  BookOpen,
  Heart,
  Sparkles,
  Flame,
  Moon,
  Sun,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  Bookmark,
  BookmarkCheck,
  Bell,
  BellOff,
  AlertTriangle,
  Settings as SettingsIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_tabs/deen")({
  head: () => ({
    meta: [
      { title: "Deen — ILWIR" },
      {
        name: "description",
        content:
          "Prayer tracker, Quran reflections, dhikr counter, and sports duas — discipline of the soul before discipline of the body.",
      },
    ],
  }),
  component: DeenPage,
});

type Dua = {
  id: string;
  slug: string;
  title: string;
  arabic: string;
  transliteration: string | null;
  meaning: string | null;
  category: string | null;
};
type Card = {
  id: string;
  ayah_ref: string;
  arabic: string;
  translation: string;
  reflection: string | null;
  theme: string | null;
};
type DeenSettings = {
  dhikr_count: number;
  dhikr_target: number;
  reminders_enabled: boolean;
  prayer_reminder_time: string;
  dhikr_reminder_time: string;
  dua_reminder_time: string;
  prayer_reminder_enabled: boolean;
  dhikr_reminder_enabled: boolean;
  dua_reminder_enabled: boolean;
};
type DuaSort = "newest" | "az";

function PrayerRing({ done, total = 5 }: { done: number; total?: number }) {
  const pct = (done / total) * 100;
  const r = 64;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-44 w-44 place-items-center">
      <svg viewBox="0 0 160 160" className="absolute inset-0 -rotate-90">
        <circle cx="80" cy="80" r={r} stroke="oklch(1 0 0 / 0.08)" strokeWidth="8" fill="none" />
        <circle
          cx="80"
          cy="80"
          r={r}
          stroke="url(#emeraldGrad)"
          strokeWidth="8"
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={c - (pct / 100) * c}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 700ms cubic-bezier(.22,1,.36,1)" }}
        />
        <defs>
          <linearGradient id="emeraldGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="oklch(0.42 0.12 160)" />
            <stop offset="100%" stopColor="oklch(0.78 0.17 156)" />
          </linearGradient>
        </defs>
      </svg>
      <div className="text-center">
        <p className="font-display text-4xl font-bold text-pearl">
          {done}/{total}
        </p>
        <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">Today's prayers</p>
      </div>
    </div>
  );
}

function DeenSkeleton() {
  return (
    <div className="space-y-4 px-5 pt-5 pb-10">
      <Skeleton className="h-10 w-40" />
      <Skeleton className="h-60 w-full rounded-3xl" />
      <Skeleton className="h-32 w-full rounded-3xl" />
      <Skeleton className="h-44 w-full rounded-3xl" />
      <Skeleton className="h-48 w-full rounded-3xl" />
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
    </div>
  );
}

const REMINDER_STORAGE_KEY = "ilwir-deen-reminder-fired";

function shouldFire(timeHHmm: string, lastFiredDate: string | null, todayKey: string): boolean {
  if (lastFiredDate === todayKey) return false;
  const [h, m] = timeHHmm.split(":").map(Number);
  const now = new Date();
  if (now.getHours() < h) return false;
  if (now.getHours() === h && now.getMinutes() < m) return false;
  return true;
}

function useDailyReminders(settings: DeenSettings | undefined) {
  useEffect(() => {
    if (!settings || !settings.reminders_enabled) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;

    const fire = () => {
      const today = new Date().toISOString().slice(0, 10);
      let fired: Record<string, string> = {};
      try {
        fired = JSON.parse(localStorage.getItem(REMINDER_STORAGE_KEY) || "{}");
      } catch {}
      const checks: { key: string; time: string; title: string; body: string; on: boolean }[] = [
        {
          key: "prayer",
          time: settings.prayer_reminder_time,
          title: "Prayer Tracker",
          body: "Have you logged your prayers today?",
          on: settings.prayer_reminder_enabled,
        },
        {
          key: "dhikr",
          time: settings.dhikr_reminder_time,
          title: "Dhikr Reminder",
          body: "Take a moment for Subhanallah · Alhamdulillah · Allahu Akbar.",
          on: settings.dhikr_reminder_enabled,
        },
        {
          key: "dua",
          time: settings.dua_reminder_time,
          title: "Sports Dua",
          body: "Open today's dua before training.",
          on: settings.dua_reminder_enabled,
        },
      ];
      for (const c of checks) {
        if (!c.on) continue;
        if (shouldFire(c.time, fired[c.key] ?? null, today)) {
          try {
            new Notification(`ILWIR · ${c.title}`, { body: c.body });
            fired[c.key] = today;
          } catch {}
        }
      }
      localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify(fired));
    };

    fire();
    const id = window.setInterval(fire, 60_000);
    return () => window.clearInterval(id);
  }, [
    settings?.reminders_enabled,
    settings?.prayer_reminder_time,
    settings?.dhikr_reminder_time,
    settings?.dua_reminder_time,
    settings?.prayer_reminder_enabled,
    settings?.dhikr_reminder_enabled,
    settings?.dua_reminder_enabled,
  ]);
}

function DeenPage() {
  const { barakah, setBarakah } = useApp();

  const feedFn = useServerFn(getDeenFeed);
  const toggleFn = useServerFn(togglePrayer);
  const bookmarkFn = useServerFn(toggleDuaBookmark);
  const settingsFn = useServerFn(updateDeenSettings);
  const qc = useQueryClient();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["deen-feed"],
    queryFn: () => feedFn(),
    retry: 1,
  });

  const settings = data?.settings as DeenSettings | undefined;
  useDailyReminders(settings);

  const toggle = useMutation({
    mutationFn: (input: { prayer: string; done: boolean }) => toggleFn({ data: input } as any),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ["deen-feed"] });
      const prev = qc.getQueryData<any>(["deen-feed"]);
      if (prev) {
        qc.setQueryData(["deen-feed"], {
          ...prev,
          prayers: prev.prayers.map((p: any) =>
            p.key === input.prayer ? { ...p, done: input.done } : p,
          ),
        });
      }
      return { prev };
    },
    onError: (_e, _i, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deen-feed"], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["deen-feed"] }),
  });

  const bookmarkMut = useMutation({
    mutationFn: (input: { duaId: string; bookmarked: boolean }) =>
      bookmarkFn({ data: input } as any),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: ["deen-feed"] });
      const prev = qc.getQueryData<any>(["deen-feed"]);
      if (prev) {
        const set = new Set<string>(prev.bookmarks ?? []);
        if (input.bookmarked) set.add(input.duaId);
        else set.delete(input.duaId);
        qc.setQueryData(["deen-feed"], { ...prev, bookmarks: Array.from(set) });
      }
      return { prev };
    },
    onError: (_e, _i, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deen-feed"], ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["deen-feed"] }),
  });

  // Dhikr — server-persisted with debounced flush + optimistic UI.
  const settingsMut = useMutation({
    mutationFn: (patch: Partial<DeenSettings>) => settingsFn({ data: patch } as any),
    onMutate: async (patch) => {
      await qc.cancelQueries({ queryKey: ["deen-feed"] });
      const prev = qc.getQueryData<any>(["deen-feed"]);
      if (prev) {
        qc.setQueryData(["deen-feed"], {
          ...prev,
          settings: { ...prev.settings, ...patch },
        });
      }
      return { prev };
    },
    onError: (_e, _i, ctx) => {
      if (ctx?.prev) qc.setQueryData(["deen-feed"], ctx.prev);
    },
  });

  // Local dhikr counter for instant feedback, flushed to server.
  const [dhikrLocal, setDhikrLocal] = useState<number | null>(null);
  useEffect(() => {
    if (settings && dhikrLocal === null) setDhikrLocal(settings.dhikr_count);
  }, [settings, dhikrLocal]);
  const flushTimer = useRef<number | null>(null);
  const scheduleFlush = (next: number) => {
    if (flushTimer.current) window.clearTimeout(flushTimer.current);
    flushTimer.current = window.setTimeout(() => {
      settingsMut.mutate({ dhikr_count: next });
    }, 600);
  };
  const dhikr = dhikrLocal ?? settings?.dhikr_count ?? 0;
  const dhikrTarget = settings?.dhikr_target ?? 33;

  const completed = data?.prayers.filter((p) => p.done).length ?? 0;
  const streak = data?.streak ?? 0;
  const cards = (data?.cards ?? []) as Card[];
  const duas = (data?.duas ?? []) as Dua[];
  const bookmarks = new Set<string>(data?.bookmarks ?? []);

  const [cardIdx, setCardIdx] = useState(0);
  const activeCard = cards[cardIdx % Math.max(1, cards.length)];

  const [duaOpen, setDuaOpen] = useState(false);
  const [duaFilter, setDuaFilter] = useState<"all" | "saved">("all");
  const [duaSort, setDuaSort] = useState<DuaSort>("newest");
  const [duaIdx, setDuaIdx] = useState(0);
  const filteredDuas = useMemo(() => {
    const base = duaFilter === "saved" ? duas.filter((d) => bookmarks.has(d.id)) : duas.slice();
    if (duaSort === "az") base.sort((a, b) => a.title.localeCompare(b.title));
    // "newest": server already returns duas ordered by created_at desc — preserve order.
    return base;
  }, [duaFilter, duaSort, duas, bookmarks]);
  const activeDua = filteredDuas[duaIdx];
  useEffect(() => {
    if (duaIdx >= filteredDuas.length) setDuaIdx(0);
  }, [filteredDuas.length, duaIdx]);

  const [settingsOpen, setSettingsOpen] = useState(false);

  const weekly = data?.weekly ?? [];
  const weekMax = useMemo(() => Math.max(5, ...weekly.map((w) => w.count)), [weekly]);

  if (isLoading) return <DeenSkeleton />;

  if (isError) {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Couldn't load your Deen feed"
        description={(error as Error)?.message ?? "Please check your connection and try again."}
        action={
          <button
            onClick={() => refetch()}
            className="rounded-full bg-gradient-emerald px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
          >
            Retry
          </button>
        }
      />
    );
  }

  return (
    <div className="pb-10">
      <section className="px-5 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold text-pearl">Deen</h1>
            <p className="mt-1 text-sm text-mist">
              Discipline of the soul before discipline of the body.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-2xl border border-border bg-card text-mist"
              aria-label="Deen settings"
            >
              <SettingsIcon className="h-4 w-4" />
            </button>
            <button
              onClick={() => setBarakah(!barakah)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-2xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
                barakah
                  ? "border-gold/50 bg-gold/10 text-gold shadow-gold-soft"
                  : "border-border bg-card text-mist",
              )}
              aria-pressed={barakah}
            >
              {barakah ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              Barakah
            </button>
          </div>
        </div>
      </section>

      {!barakah && (
        <section className="mx-5 mt-5 rounded-3xl border border-gold/30 bg-card p-5 text-center shadow-gold-soft">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
            Barakah Mode
          </p>
          <p className="mt-2 font-display text-base font-bold text-pearl">
            Activate Barakah to unlock your Prayer Tracker, Quran reflections, and dhikr counter.
          </p>
          <button
            onClick={() => setBarakah(true)}
            className="mt-4 inline-flex rounded-full bg-gradient-gold px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
          >
            Turn on Barakah
          </button>
        </section>
      )}

      {barakah && (
        <>
          <section className="mx-5 mt-5 flex flex-col items-center rounded-3xl border border-gold/30 bg-gradient-onyx p-6 shadow-elegant">
            <PrayerRing done={completed} />
            <div className="mt-5 grid w-full grid-cols-5 gap-1.5">
              {PRAYER_META.map((p) => {
                const isDone =
                  data?.prayers.find((x) => x.key === p.key)?.done ?? false;
                return (
                  <button
                    key={p.key}
                    onClick={() => toggle.mutate({ prayer: p.key, done: !isDone })}
                    disabled={!data}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] font-semibold uppercase tracking-[0.14em] transition active:scale-95 disabled:opacity-50",
                      isDone
                        ? "border-emerald-core/40 bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                        : "border-border bg-card text-mist",
                    )}
                    aria-pressed={isDone}
                    aria-label={`${p.label} prayer ${isDone ? "completed" : "not completed"}`}
                  >
                    {p.label}
                    <span className="text-[9px] text-mist">{p.time}</span>
                    {isDone && <Check className="h-3 w-3" />}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mx-5 mt-4 rounded-3xl border border-gold/25 bg-card p-4 shadow-gold-soft">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
                <Flame className="h-5 w-5 text-onyx" />
              </div>
              <div className="flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                  Spiritual streak
                </p>
                <p className="font-display text-lg font-bold text-pearl">
                  {streak} day{streak === 1 ? "" : "s"} · all 5 prayers
                </p>
              </div>
              <p className="font-display text-2xl">{streak > 0 ? "🔥" : "·"}</p>
            </div>

            <div className="mt-4 flex h-16 items-end gap-1.5">
              {weekly.map((w) => {
                const h = Math.max(4, (w.count / weekMax) * 100);
                const full = w.count === 5;
                const label = new Date(w.date + "T00:00:00").toLocaleDateString(undefined, {
                  weekday: "narrow",
                });
                return (
                  <div key={w.date} className="flex flex-1 flex-col items-center gap-1">
                    <div
                      className={cn(
                        "w-full rounded-md transition-all",
                        full
                          ? "bg-gradient-to-t from-emerald-core/60 to-emerald-glow"
                          : w.count > 0
                            ? "bg-emerald-core/30"
                            : "bg-border/40",
                      )}
                      style={{ height: `${h}%` }}
                      title={`${w.count}/5`}
                    />
                    <span className="text-[9px] uppercase tracking-widest text-mist">{label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Quran cards */}
          {cards.length === 0 ? (
            <div className="mx-5 mt-4">
              <EmptyState
                icon={BookOpen}
                title="No Quran reflections yet"
                description="Daily ayah cards will appear here once content is published."
              />
            </div>
          ) : (
            activeCard && (
              <section className="mx-5 mt-4 overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-emerald p-5 shadow-emerald-soft">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-pearl/70">
                    Quran reflection {activeCard.theme ? `· ${activeCard.theme}` : ""}
                  </p>
                  <div className="flex gap-1">
                    <button
                      onClick={() => setCardIdx((i) => (i - 1 + cards.length) % cards.length)}
                      className="grid h-7 w-7 place-items-center rounded-full border border-pearl/20 text-pearl/80"
                      aria-label="Previous reflection"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setCardIdx((i) => (i + 1) % cards.length)}
                      className="grid h-7 w-7 place-items-center rounded-full border border-pearl/20 text-pearl/80"
                      aria-label="Next reflection"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p
                  dir="rtl"
                  lang="ar"
                  className="mt-3 text-right font-arabic text-2xl leading-loose text-pearl"
                >
                  {activeCard.arabic}
                </p>
                <p className="mt-2 text-[13px] italic text-pearl/90">"{activeCard.translation}"</p>
                {activeCard.reflection && (
                  <p className="mt-2 text-[12px] text-pearl/80">{activeCard.reflection}</p>
                )}
                <p className="mt-1 text-[11px] text-pearl/70">— {activeCard.ayah_ref}</p>
              </section>
            )
          )}

          {/* Dhikr */}
          <section className="mx-5 mt-4 rounded-3xl border border-emerald-core/30 bg-card p-5 shadow-elegant">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
                  Dhikr counter
                </p>
                <p className="mt-1 font-display text-base font-bold text-pearl">
                  Subhanallah · Alhamdulillah · Allahu Akbar
                </p>
              </div>
              <button
                onClick={() => {
                  setDhikrLocal(0);
                  scheduleFlush(0);
                }}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-onyx text-mist"
                aria-label="Reset dhikr"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
            <button
              onClick={() => {
                const next = dhikr + 1;
                setDhikrLocal(next);
                scheduleFlush(next);
              }}
              className="mt-4 grid w-full place-items-center rounded-2xl bg-gradient-emerald py-8 shadow-emerald-soft transition active:scale-[0.98]"
              aria-label="Tap to count dhikr"
            >
              <p className="font-display text-5xl font-bold text-primary-foreground">{dhikr}</p>
              <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.3em] text-primary-foreground/80">
                Tap to count · target {dhikrTarget}
              </p>
            </button>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-onyx">
              <div
                className="h-full bg-gradient-to-r from-emerald-core to-emerald-glow transition-all"
                style={{ width: `${Math.min(100, (dhikr / dhikrTarget) * 100)}%` }}
              />
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-mist">
              <span>Target</span>
              <div className="flex items-center gap-1">
                {[33, 100, 500].map((t) => (
                  <button
                    key={t}
                    onClick={() => settingsMut.mutate({ dhikr_target: t })}
                    className={cn(
                      "rounded-full border px-2 py-1 text-[10px] font-semibold",
                      dhikrTarget === t
                        ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                        : "border-border bg-onyx text-mist",
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      <section className="mx-5 mt-4 grid grid-cols-2 gap-3">
        <button
          onClick={() => {
            setDuaFilter("all");
            setDuaIdx(0);
            setDuaOpen(true);
          }}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:border-emerald-core/40"
        >
          <BookOpen className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Sports Duas</p>
          <p className="text-[11px] text-mist">{duas.length} saved</p>
        </button>
        <button
          onClick={() => {
            setDuaFilter("saved");
            setDuaIdx(0);
            setDuaOpen(true);
          }}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:border-emerald-core/40"
        >
          <BookmarkCheck className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Bookmarked</p>
          <p className="text-[11px] text-mist">{bookmarks.size} duas</p>
        </button>
        <button
          onClick={() => setBarakah(true)}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant"
        >
          <Heart className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Dhikr Counter</p>
          <p className="text-[11px] text-mist">{dhikr} today</p>
        </button>
        <button
          onClick={() => setSettingsOpen(true)}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant"
        >
          {settings?.reminders_enabled ? (
            <Bell className="h-5 w-5 text-emerald-glow" />
          ) : (
            <BellOff className="h-5 w-5 text-mist" />
          )}
          <p className="mt-3 font-display text-sm font-bold text-pearl">Reminders</p>
          <p className="text-[11px] text-mist">
            {settings?.reminders_enabled ? "On · customize times" : "Off"}
          </p>
        </button>
      </section>

      {/* Dua modal */}
      {duaOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-onyx/80 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setDuaOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md overflow-hidden rounded-t-[2rem] border border-emerald-core/30 bg-gradient-onyx p-6 shadow-emerald-soft sm:rounded-3xl"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-emerald-core/20 blur-3xl"
            />
            <button
              onClick={() => setDuaOpen(false)}
              className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-mist"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setDuaFilter("all");
                  setDuaIdx(0);
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] transition",
                  duaFilter === "all"
                    ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                    : "border-border bg-card text-mist",
                )}
              >
                All · {duas.length}
              </button>
              <button
                onClick={() => {
                  setDuaFilter("saved");
                  setDuaIdx(0);
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] transition",
                  duaFilter === "saved"
                    ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                    : "border-border bg-card text-mist",
                )}
              >
                Saved · {bookmarks.size}
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-[0.24em] text-mist">Sort by</span>
              <div className="flex gap-1">
                {([
                  ["newest", "Newest"],
                  ["az", "A–Z"],
                ] as [DuaSort, string][]).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => {
                      setDuaSort(key);
                      setDuaIdx(0);
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] transition",
                      duaSort === key
                        ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                        : "border-border bg-card text-mist",
                    )}
                    aria-pressed={duaSort === key}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredDuas.length === 0 ? (
              <div className="mt-8 mb-4 text-center">
                <Bookmark className="mx-auto h-8 w-8 text-mist" />
                <p className="mt-3 font-display text-base font-bold text-pearl">
                  {duaFilter === "saved" ? "No saved duas yet" : "No duas available"}
                </p>
                <p className="mt-1 text-[12px] text-mist">
                  {duaFilter === "saved"
                    ? "Tap the bookmark icon on a dua to save it for later."
                    : "Check back soon — content is being published."}
                </p>
              </div>
            ) : activeDua ? (
              <>
                <div className="mt-5 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-emerald-glow">
                    <Sparkles className="h-4 w-4" />
                    <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
                      {activeDua.category ?? "Dua"} · {activeDua.title}
                    </span>
                  </div>
                  <button
                    onClick={() =>
                      bookmarkMut.mutate({
                        duaId: activeDua.id,
                        bookmarked: !bookmarks.has(activeDua.id),
                      })
                    }
                    className={cn(
                      "grid h-9 w-9 place-items-center rounded-full border transition",
                      bookmarks.has(activeDua.id)
                        ? "border-gold/50 bg-gold/15 text-gold"
                        : "border-border bg-card text-mist",
                    )}
                    aria-label={
                      bookmarks.has(activeDua.id) ? "Remove bookmark" : "Save dua"
                    }
                    aria-pressed={bookmarks.has(activeDua.id)}
                  >
                    {bookmarks.has(activeDua.id) ? (
                      <BookmarkCheck className="h-4 w-4" />
                    ) : (
                      <Bookmark className="h-4 w-4" />
                    )}
                  </button>
                </div>

                <p
                  dir="rtl"
                  lang="ar"
                  className="mt-5 text-right font-display text-2xl leading-relaxed text-pearl"
                >
                  {activeDua.arabic}
                </p>
                {activeDua.transliteration && (
                  <p className="mt-4 text-sm italic text-mist">{activeDua.transliteration}</p>
                )}
                {activeDua.meaning && (
                  <p className="mt-3 text-sm text-pearl/80">{activeDua.meaning}</p>
                )}

                <div className="mt-6 flex items-center justify-between gap-2">
                  <button
                    onClick={() =>
                      setDuaIdx((i) => (i - 1 + filteredDuas.length) % filteredDuas.length)
                    }
                    className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist"
                    aria-label="Previous dua"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <p className="text-[10px] uppercase tracking-[0.3em] text-mist">
                    {duaIdx + 1} / {filteredDuas.length}
                  </p>
                  <button
                    onClick={() => setDuaIdx((i) => (i + 1) % filteredDuas.length)}
                    className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist"
                    aria-label="Next dua"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Settings modal */}
      {settingsOpen && settings && (
        <SettingsModal
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={(patch) => settingsMut.mutate(patch)}
        />
      )}
    </div>
  );
}

function SettingsModal({
  settings,
  onClose,
  onSave,
}: {
  settings: DeenSettings;
  onClose: () => void;
  onSave: (patch: Partial<DeenSettings>) => void;
}) {
  const [enabled, setEnabled] = useState(settings.reminders_enabled);
  const [prayer, setPrayer] = useState(settings.prayer_reminder_time);
  const [dhikr, setDhikr] = useState(settings.dhikr_reminder_time);
  const [dua, setDua] = useState(settings.dua_reminder_time);
  const [prayerOn, setPrayerOn] = useState(settings.prayer_reminder_enabled);
  const [dhikrOn, setDhikrOn] = useState(settings.dhikr_reminder_enabled);
  const [duaOn, setDuaOn] = useState(settings.dua_reminder_enabled);
  const [target, setTarget] = useState(settings.dhikr_target);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported",
  );
  const [testStatus, setTestStatus] = useState<string | null>(null);

  const requestPerm = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const p = await Notification.requestPermission();
    setPermission(p);
  };

  const testReminders = () => {
    if (permission !== "granted") {
      setTestStatus("Allow notifications first to test.");
      return;
    }
    const items = [
      prayerOn && { title: "Prayer Tracker", body: "Test · log your prayers today." },
      dhikrOn && { title: "Dhikr Reminder", body: "Test · time for dhikr." },
      duaOn && { title: "Sports Dua", body: "Test · open today's dua." },
    ].filter(Boolean) as { title: string; body: string }[];
    if (items.length === 0) {
      setTestStatus("Turn on at least one reminder to test.");
      return;
    }
    items.forEach((item, idx) => {
      setTimeout(() => {
        try {
          new Notification(`ILWIR · ${item.title}`, { body: item.body });
        } catch {}
      }, idx * 400);
    });
    setTestStatus(`Sent ${items.length} test notification${items.length === 1 ? "" : "s"}.`);
  };

  const save = () => {
    onSave({
      reminders_enabled: enabled,
      prayer_reminder_time: prayer,
      dhikr_reminder_time: dhikr,
      dua_reminder_time: dua,
      prayer_reminder_enabled: prayerOn,
      dhikr_reminder_enabled: dhikrOn,
      dua_reminder_enabled: duaOn,
      dhikr_target: target,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-onyx/80 p-4 backdrop-blur-md sm:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-[2rem] border border-emerald-core/30 bg-gradient-onyx p-6 shadow-elegant sm:rounded-3xl"
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-mist"
          aria-label="Close settings"
        >
          <X className="h-4 w-4" />
        </button>

        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          Deen reminders
        </p>
        <p className="mt-1 font-display text-lg font-bold text-pearl">Customize your day</p>

        <label className="mt-5 flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3">
          <span className="text-sm text-pearl">Enable daily reminders</span>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>

        {permission === "default" && (
          <div className="mt-3 rounded-2xl border border-gold/40 bg-gold/10 p-3">
            <p className="text-[11px] text-gold">
              Browser notifications are off. Allow them to receive reminders even when ILWIR is in
              the background.
            </p>
            <button
              onClick={requestPerm}
              className="mt-2 w-full rounded-full bg-gradient-gold px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx"
            >
              Allow browser notifications
            </button>
          </div>
        )}
        {permission === "denied" && (
          <div className="mt-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-3">
            <p className="text-[11px] font-semibold text-destructive">
              Notifications are blocked
            </p>
            <p className="mt-1 text-[11px] text-mist">
              To receive reminders, open your browser site settings for ILWIR and set Notifications
              to "Allow", then reload this page.
            </p>
          </div>
        )}
        {permission === "unsupported" && (
          <p className="mt-3 text-[11px] text-mist">
            Your browser doesn't support notifications — reminders will still surface in-app.
          </p>
        )}

        <div className="mt-5 grid grid-cols-1 gap-3">
          <ReminderRow
            label="Prayer tracker"
            time={prayer}
            onTime={setPrayer}
            on={prayerOn}
            onToggle={setPrayerOn}
            disabled={!enabled}
          />
          <ReminderRow
            label="Dhikr prompt"
            time={dhikr}
            onTime={setDhikr}
            on={dhikrOn}
            onToggle={setDhikrOn}
            disabled={!enabled}
          />
          <ReminderRow
            label="Sports dua"
            time={dua}
            onTime={setDua}
            on={duaOn}
            onToggle={setDuaOn}
            disabled={!enabled}
          />
        </div>

        <button
          onClick={testReminders}
          disabled={!enabled}
          className="mt-4 w-full rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow disabled:opacity-50"
        >
          Test reminders
        </button>
        {testStatus && <p className="mt-2 text-center text-[11px] text-mist">{testStatus}</p>}

        <div className="mt-5 rounded-2xl border border-border bg-card p-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">Dhikr target</p>
          <input
            type="number"
            min={1}
            max={10000}
            value={target}
            onChange={(e) => setTarget(Math.max(1, Number(e.target.value) || 1))}
            className="mt-2 w-full rounded-xl border border-border bg-onyx px-3 py-2 font-display text-lg text-pearl outline-none focus:border-emerald-core/50"
          />
        </div>

        <button
          onClick={save}
          className="mt-6 w-full rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
        >
          Save reminders
        </button>
      </div>
    </div>
  );
}

function ReminderRow({
  label,
  time,
  onTime,
  on,
  onToggle,
  disabled,
}: {
  label: string;
  time: string;
  onTime: (v: string) => void;
  on: boolean;
  onToggle: (v: boolean) => void;
  disabled?: boolean;
}) {
  const off = disabled || !on;
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card px-4 py-3 transition",
        disabled && "opacity-50",
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-pearl">{label}</span>
        <label className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
            {on ? "On" : "Off"}
          </span>
          <input
            type="checkbox"
            checked={on}
            disabled={disabled}
            onChange={(e) => onToggle(e.target.checked)}
            className="h-5 w-5 accent-emerald-500"
          />
        </label>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">Time</span>
        <input
          type="time"
          value={time}
          disabled={off}
          onChange={(e) => onTime(e.target.value)}
          className="rounded-lg border border-border bg-onyx px-2 py-1 font-mono text-sm text-pearl outline-none focus:border-emerald-core/50 disabled:opacity-50"
        />
      </div>
    </div>
  );
}

function TimeRow({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3 transition",
        disabled && "opacity-50",
      )}
    >
      <span className="text-sm text-pearl">{label}</span>
      <input
        type="time"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-border bg-onyx px-2 py-1 font-mono text-sm text-pearl outline-none focus:border-emerald-core/50"
      />
    </label>
  );
}
