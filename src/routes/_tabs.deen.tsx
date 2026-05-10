import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { prayers } from "@/lib/mock";
import { useApp } from "@/lib/store";
import { BookOpen, Heart, Sparkles, Flame, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_tabs/deen")({
  head: () => ({ meta: [{ title: "Deen — ILWIR" }] }),
  component: DeenPage,
});

function PrayerRing({ done }: { done: number }) {
  const total = 5;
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
        <p className="font-display text-4xl font-bold text-pearl">{done}/{total}</p>
        <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">Today's prayers</p>
      </div>
    </div>
  );
}

function DeenPage() {
  const { barakah, setBarakah } = useApp();
  const [done, setDone] = useState<Record<string, boolean>>({ fajr: true, dhuhr: true });
  const completed = Object.values(done).filter(Boolean).length;

  return (
    <div className="pb-10">
      <section className="px-5 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-bold text-pearl">Deen</h1>
            <p className="mt-1 text-sm text-mist">Discipline of the soul before discipline of the body.</p>
          </div>
          <button
            onClick={() => setBarakah(!barakah)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-2xl border px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
              barakah ? "border-gold/50 bg-gold/10 text-gold" : "border-border bg-card text-mist"
            )}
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
            Activate Barakah to unlock your Prayer Tracker and daily Quran reflection.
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
          {/* Prayer ring */}
          <section className="mx-5 mt-5 flex flex-col items-center rounded-3xl border border-gold/30 bg-gradient-onyx p-6 shadow-elegant">
            <PrayerRing done={completed} />
            <div className="mt-5 grid w-full grid-cols-5 gap-1.5">
              {prayers.map((p) => {
                const isDone = done[p.key];
                return (
                  <button
                    key={p.key}
                    onClick={() => setDone((d) => ({ ...d, [p.key]: !d[p.key] }))}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] font-semibold uppercase tracking-[0.14em] transition",
                      isDone
                        ? "border-emerald-core/40 bg-emerald-core/15 text-emerald-glow"
                        : "border-border bg-card text-mist"
                    )}
                  >
                    {p.label}
                    <span className="text-[9px] text-mist">{p.time}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Streak */}
          <section className="mx-5 mt-4 flex items-center gap-3 rounded-3xl border border-gold/25 bg-card p-4 shadow-gold-soft">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
              <Flame className="h-5 w-5 text-onyx" />
            </div>
            <div className="flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">Spiritual streak</p>
              <p className="font-display text-lg font-bold text-pearl">7 day · all 5 prayers</p>
            </div>
            <p className="font-display text-2xl font-bold text-gold">🔥</p>
          </section>

          {/* Quran card — premium emerald diamond luxury */}
          <section className="mx-5 mt-4 overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-emerald p-5 shadow-emerald-soft">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-pearl/70">Quran reflection · workrate</p>
            <p className="mt-3 text-right font-arabic text-2xl leading-loose text-pearl">
              وَأَن لَّيْسَ لِلْإِنسَٰنِ إِلَّا مَا سَعَىٰ
            </p>
            <p className="mt-2 text-[13px] italic text-pearl/90">
              "And that man shall have nothing but what he strives for."
            </p>
            <p className="mt-1 text-[11px] text-pearl/70">— Surah An-Najm 53:39</p>
          </section>
        </>
      )}

      {/* Cards grid */}
      <section className="mx-5 mt-4 grid grid-cols-2 gap-3">
        {[
          { icon: Heart, label: "Dhikr Counter", value: "247 today" },
          { icon: BookOpen, label: "Sports Duas", value: "12 saved" },
          { icon: Sparkles, label: "Soul Recovery", value: "Tap to start" },
          { icon: Moon, label: "Friday Reminder", value: "In 2 days" },
        ].map((c) => (
          <button key={c.label} className="rounded-2xl border border-border bg-card p-4 text-left shadow-elegant">
            <c.icon className="h-5 w-5 text-emerald-glow" />
            <p className="mt-3 font-display text-sm font-bold text-pearl">{c.label}</p>
            <p className="text-[11px] text-mist">{c.value}</p>
          </button>
        ))}
      </section>
    </div>
  );
}
