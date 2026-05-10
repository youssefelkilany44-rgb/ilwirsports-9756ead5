import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { getDeenFeed, togglePrayer } from "@/lib/deen.functions";
import { prayers as PRAYER_META } from "@/lib/mock";
import { useApp } from "@/lib/store";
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

function DeenPage() {
  const { barakah, setBarakah } = useApp();
  const dhikr = useApp((s) => s.dhikr);
  const dhikrTarget = useApp((s) => s.dhikrTarget);
  const incDhikr = useApp((s) => s.incDhikr);
  const resetDhikr = useApp((s) => s.resetDhikr);

  const feedFn = useServerFn(getDeenFeed);
  const toggleFn = useServerFn(togglePrayer);
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["deen-feed"],
    queryFn: () => feedFn(),
  });

  const toggle = useMutation({
    mutationFn: (input: { prayer: string; done: boolean }) =>
      toggleFn({ data: input } as any),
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

  const completed = data?.prayers.filter((p) => p.done).length ?? 0;
  const streak = data?.streak ?? 0;
  const cards = (data?.cards ?? []) as Card[];
  const duas = (data?.duas ?? []) as Dua[];

  const [cardIdx, setCardIdx] = useState(0);
  const activeCard = cards[cardIdx % Math.max(1, cards.length)];

  const [duaOpen, setDuaOpen] = useState(false);
  const [duaIdx, setDuaIdx] = useState(0);
  const activeDua = duas[duaIdx];

  const weekly = data?.weekly ?? [];
  const weekMax = useMemo(() => Math.max(5, ...weekly.map((w) => w.count)), [weekly]);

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
          {/* Prayer ring + 5 prayers */}
          <section className="mx-5 mt-5 flex flex-col items-center rounded-3xl border border-gold/30 bg-gradient-onyx p-6 shadow-elegant">
            <PrayerRing done={completed} />
            <div className="mt-5 grid w-full grid-cols-5 gap-1.5">
              {PRAYER_META.map((p) => {
                const isDone =
                  data?.prayers.find((x) => x.key === p.key)?.done ?? false;
                return (
                  <button
                    key={p.key}
                    onClick={() =>
                      toggle.mutate({ prayer: p.key, done: !isDone })
                    }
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

          {/* Streak + 7-day chart */}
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

          {/* Quran card carousel */}
          {activeCard && (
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
          )}

          {/* Dhikr counter */}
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
                onClick={resetDhikr}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-onyx text-mist"
                aria-label="Reset dhikr"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
            <button
              onClick={incDhikr}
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
          </section>
        </>
      )}

      {/* Quick cards grid (always visible) */}
      <section className="mx-5 mt-4 grid grid-cols-2 gap-3">
        <button
          onClick={() => {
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
          onClick={() => setBarakah(true)}
          className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant transition hover:border-emerald-core/40"
        >
          <Heart className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Dhikr Counter</p>
          <p className="text-[11px] text-mist">{dhikr} today</p>
        </button>
        <button className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant">
          <Sparkles className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Soul Recovery</p>
          <p className="text-[11px] text-mist">Reset · breathe · return</p>
        </button>
        <button className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant">
          <Moon className="h-5 w-5 text-emerald-glow" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">Friday Reminder</p>
          <p className="text-[11px] text-mist">Recite Surah Al-Kahf</p>
        </button>
      </section>

      {/* Dua modal */}
      {duaOpen && activeDua && (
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

            <div className="flex items-center gap-2 text-emerald-glow">
              <Sparkles className="h-4 w-4" />
              <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
                {activeDua.category ?? "Dua"} · {activeDua.title}
              </span>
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
                onClick={() => setDuaIdx((i) => (i - 1 + duas.length) % duas.length)}
                className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist"
                aria-label="Previous dua"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <p className="text-[10px] uppercase tracking-[0.3em] text-mist">
                {duaIdx + 1} / {duas.length}
              </p>
              <button
                onClick={() => setDuaIdx((i) => (i + 1) % duas.length)}
                className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist"
                aria-label="Next dua"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
