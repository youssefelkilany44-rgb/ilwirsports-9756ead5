import { useEffect, useMemo, useState } from "react";
import { Check, Moon, RotateCcw, Sun, Volume2 } from "lucide-react";
import {
  getAdhkarForPeriod,
  readAdhkarProgress,
  writeAdhkarProgress,
  type AdhkarPeriod,
} from "@/lib/adhkar-catalog";
import { hapticSelection, hapticSuccess } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface AdhkarSectionProps {
  actorId: string;
  localDateKey: string;
}

function defaultAdhkarPeriod(): AdhkarPeriod {
  if (typeof Date === "undefined") return "morning";
  const h = new Date().getHours();
  return h >= 15 || h < 4 ? "evening" : "morning";
}

/**
 * DEEN-09 — Morning & Evening Adhkar (Adhkar al-Sabah wal-Masa').
 * Account-scoped, local-day-scoped private repetition progress with authentic
 * Quran & Sahih Hadith sources and full Arabic RTL readability.
 */
export function AdhkarSection({ actorId, localDateKey }: AdhkarSectionProps) {
  const [period, setPeriod] = useState<AdhkarPeriod>(defaultAdhkarPeriod);
  const [showTranslit, setShowTranslit] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>(() =>
    readAdhkarProgress(actorId, localDateKey, defaultAdhkarPeriod()),
  );

  useEffect(() => {
    setProgress(readAdhkarProgress(actorId, localDateKey, period));
  }, [actorId, localDateKey, period]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleSpeak = (id: string, arabic: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingId === id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(arabic);
    utter.lang = "ar-SA";
    utter.rate = 0.85;
    utter.onend = () => setSpeakingId((cur) => (cur === id ? null : cur));
    utter.onerror = () => setSpeakingId((cur) => (cur === id ? null : cur));
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
    hapticSelection();
  };

  const items = useMemo(() => getAdhkarForPeriod(period), [period]);

  const completedCount = useMemo(
    () => items.filter((item) => (progress[item.id] ?? 0) >= item.targetCount).length,
    [items, progress],
  );

  const increment = (id: string, target: number) => {
    setProgress((prev) => {
      const current = prev[id] ?? 0;
      const nextVal = current >= target ? target : current + 1;
      const next = { ...prev, [id]: nextVal };
      writeAdhkarProgress(actorId, localDateKey, period, next);
      if (nextVal === target && current < target) {
        hapticSuccess();
      } else {
        hapticSelection();
      }
      return next;
    });
  };

  const resetAll = () => {
    const empty: Record<string, number> = {};
    setProgress(empty);
    writeAdhkarProgress(actorId, localDateKey, period, empty);
    hapticSelection();
  };

  return (
    <section
      aria-labelledby="deen-adhkar-heading"
      data-testid="deen-adhkar-section"
      className="rounded-2xl border border-border bg-card/85 p-4 shadow-sm backdrop-blur-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-gold-ink uppercase">
            Daily Remembrance
          </p>
          <h2 id="deen-adhkar-heading" className="font-display text-lg font-bold text-pearl">
            Morning &amp; Evening Adhkar
          </h2>
          <p className="mt-0.5 text-xs text-mist">
            Private repetition progress · {completedCount} of {items.length} completed today
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Adhkar period"
            className="inline-flex rounded-xl border border-border bg-obsidian/70 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={period === "morning"}
              data-testid="adhkar-tab-morning"
              onClick={() => {
                hapticSelection();
                setPeriod("morning");
              }}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                period === "morning"
                  ? "bg-emerald-glow/20 text-pearl ring-1 ring-emerald-glow/50"
                  : "text-mist hover:text-pearl",
              )}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden />
              Morning
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={period === "evening"}
              data-testid="adhkar-tab-evening"
              onClick={() => {
                hapticSelection();
                setPeriod("evening");
              }}
              className={cn(
                "inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                period === "evening"
                  ? "bg-gold/20 text-pearl ring-1 ring-gold/50"
                  : "text-mist hover:text-pearl",
              )}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden />
              Evening
            </button>
          </div>

          <button
            type="button"
            onClick={resetAll}
            aria-label={`Reset ${period} adhkar counts`}
            className="grid h-9 w-9 place-items-center rounded-xl border border-border bg-obsidian/60 text-mist transition hover:text-pearl"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
        <button
          type="button"
          onClick={() => setShowTranslit((v) => !v)}
          className="font-medium text-emerald-ink underline-offset-4 hover:underline"
        >
          {showTranslit ? "Hide transliteration" : "Show transliteration"}
        </button>
        <span className="inline-flex items-center gap-1 text-[11px] text-mist">
          <Volume2 className="h-3 w-3" aria-hidden />
          Verified Quran &amp; Hisn al-Muslim sources
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {items.map((item) => {
          const count = progress[item.id] ?? 0;
          const done = count >= item.targetCount;
          return (
            <article
              key={item.id}
              data-testid={`adhkar-item-${item.id}`}
              className={cn(
                "rounded-xl border p-4 transition",
                done
                  ? "border-emerald-glow/45 bg-emerald-glow/[0.08]"
                  : "border-border bg-obsidian/55",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-pearl">{item.title}</h3>
                  <p className="mt-0.5 text-[11px] text-gold-ink">{item.source}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    data-testid={`adhkar-speak-${item.id}`}
                    onClick={() => toggleSpeak(item.id, item.arabic)}
                    aria-label={speakingId === item.id ? `Stop reading ${item.title}` : `Listen to ${item.title} in Arabic`}
                    aria-pressed={speakingId === item.id}
                    className={cn(
                      "grid h-10 w-10 place-items-center rounded-xl border transition active:scale-[0.95]",
                      speakingId === item.id
                        ? "border-gold/60 bg-gold/20 text-gold-ink"
                        : "border-border bg-card text-mist hover:border-gold/50 hover:text-pearl",
                    )}
                  >
                    <Volume2 className="h-4 w-4" aria-hidden />
                  </button>
                  <button
                    type="button"
                    data-testid={`adhkar-count-${item.id}`}
                    onClick={() => increment(item.id, item.targetCount)}
                    aria-label={`${item.title}: ${count} of ${item.targetCount}. Tap to count.`}
                    className={cn(
                      "inline-flex min-h-10 min-w-[74px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold tabular-nums transition active:scale-[0.96]",
                      done
                        ? "border-emerald-glow/60 bg-emerald-glow/20 text-pearl"
                        : "border-border bg-card text-pearl hover:border-gold/50",
                    )}
                  >
                    {done && <Check className="h-3.5 w-3.5 text-emerald-ink" aria-hidden />}
                    {count}/{item.targetCount}
                  </button>
                </div>
              </div>

              <p
                dir="rtl"
                lang="ar"
                className="mt-3 text-right font-serif text-lg leading-[2.05] text-pearl sm:text-xl"
              >
                {item.arabic}
              </p>

              {showTranslit && (
                <p className="mt-2 text-xs leading-relaxed text-mist italic">
                  {item.transliteration}
                </p>
              )}

              <p className="mt-2 text-xs leading-relaxed text-pearl/90">{item.translation}</p>
              <p className="mt-2 text-[11px] text-mist">{item.benefit}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
