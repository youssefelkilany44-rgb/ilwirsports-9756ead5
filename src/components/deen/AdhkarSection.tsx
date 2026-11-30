import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Moon, RotateCcw, Square, Sun, Volume2 } from "lucide-react";
import {
  QURAN_SHEIKHS,
  getAdhkarForPeriod,
  readAdhkarProgress,
  resolveAdhkarAudio,
  writeAdhkarProgress,
  type AdhkarPeriod,
  type QuranSheikhId,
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
 * DEEN-09 / R159 — Morning & Evening Adhkar (Adhkar al-Sabah wal-Masa').
 * Streams verified HTTPS official Sheikh recitations (everyayah.com & Hisn al-Muslim)
 * with Sheikh selector, sequential Three Quls playback, reciter attribution badge,
 * and automatic offline Web Speech fallback.
 */
export function AdhkarSection({ actorId, localDateKey }: AdhkarSectionProps) {
  const [period, setPeriod] = useState<AdhkarPeriod>(defaultAdhkarPeriod);
  const [showTranslit, setShowTranslit] = useState(true);
  const [sheikhId, setSheikhId] = useState<QuranSheikhId>("alafasy");
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [activeReciter, setActiveReciter] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playlistRef = useRef<string[]>([]);
  const playlistIndexRef = useRef(0);

  const [progress, setProgress] = useState<Record<string, number>>(() =>
    readAdhkarProgress(actorId, localDateKey, defaultAdhkarPeriod()),
  );

  useEffect(() => {
    setProgress(readAdhkarProgress(actorId, localDateKey, period));
  }, [actorId, localDateKey, period]);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onplaying = null;
      audioRef.current = null;
    }
    playlistRef.current = [];
    playlistIndexRef.current = 0;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingId(null);
    setLoadingAudioId(null);
    setActiveReciter(null);
  };

  useEffect(() => {
    return () => stopPlayback();
  }, []);

  const fallbackSpeech = (id: string, arabic: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setPlayingId(null);
      setLoadingAudioId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(arabic);
    utter.lang = "ar-SA";
    utter.rate = 0.85;
    utter.onend = () => setPlayingId((cur) => (cur === id ? null : cur));
    utter.onerror = () => setPlayingId((cur) => (cur === id ? null : cur));
    setLoadingAudioId(null);
    setPlayingId(id);
    setActiveReciter("Offline Arabic Voice (fallback)");
    window.speechSynthesis.speak(utter);
  };

  const playTrackAt = (id: string, arabic: string, urls: string[], idx: number, reciter: string) => {
    if (idx >= urls.length) {
      stopPlayback();
      return;
    }
    const audio = new Audio(urls[idx]);
    audio.crossOrigin = "anonymous";
    audioRef.current = audio;
    playlistRef.current = urls;
    playlistIndexRef.current = idx;

    audio.onplaying = () => {
      setLoadingAudioId(null);
      setPlayingId(id);
      setActiveReciter(reciter);
    };
    audio.onended = () => {
      if (playlistIndexRef.current + 1 < playlistRef.current.length) {
        playTrackAt(id, arabic, urls, idx + 1, reciter);
      } else {
        stopPlayback();
      }
    };
    audio.onerror = () => {
      // Offline or CDN error -> gracefully fall back to browser Arabic voice
      audioRef.current = null;
      fallbackSpeech(id, arabic);
    };

    setLoadingAudioId(id);
    setPlayingId(id);
    setActiveReciter(reciter);
    void audio.play().catch(() => {
      audioRef.current = null;
      fallbackSpeech(id, arabic);
    });
  };

  const toggleSpeak = (id: string, arabic: string) => {
    if (typeof window === "undefined") return;
    if (playingId === id) {
      stopPlayback();
      return;
    }
    const { urls, reciter, audioMode } = resolveAdhkarAudio(id, sheikhId);
    if (audioMode === "evening-text-only" || urls.length === 0) {
      return;
    }
    stopPlayback();
    hapticSelection();
    playTrackAt(id, arabic, urls, 0, reciter);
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
      className="ilwir-emerald-crystal rounded-2xl border p-4 shadow-sm backdrop-blur-sm sm:p-5"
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
                  ? "bg-emerald-glow/20 text-pearl ring-1 ring-emerald-glow/50"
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

      {/* Official Qur'an Sheikh Selector */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gold/25 bg-gold/5 px-3 py-2 text-xs">
        <label htmlFor="adhkar-sheikh-select" className="font-semibold text-gold-ink">
          Qur&apos;an Sheikh
        </label>
        <select
          id="adhkar-sheikh-select"
          data-testid="adhkar-sheikh-selector"
          value={sheikhId}
          onChange={(e) => {
            stopPlayback();
            setSheikhId(e.target.value as QuranSheikhId);
            hapticSelection();
          }}
          className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-pearl outline-none focus:border-gold"
        >
          {QURAN_SHEIKHS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {activeReciter && (
        <div
          data-testid="adhkar-reciter-badge"
          className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-emerald-core/35 bg-emerald-core/10 px-3 py-1.5 text-[11px] text-emerald-ink"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Volume2 className="h-3.5 w-3.5" aria-hidden />
            Reciting: {activeReciter}
          </span>
          <button
            type="button"
            onClick={stopPlayback}
            className="rounded-full border border-emerald-core/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider hover:bg-emerald-core/20"
          >
            Stop
          </button>
        </div>
      )}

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
          Official Sheikh audio · Hisn al-Muslim
        </span>
      </div>

      <div className="mt-4 space-y-3">
        {items.map((item) => {
          const count = progress[item.id] ?? 0;
          const done = count >= item.targetCount;
          const isPlaying = playingId === item.id;
          const isLoading = loadingAudioId === item.id;
          const { reciter, audioMode } = resolveAdhkarAudio(item.id, sheikhId);
          const isTextOnlyEvening = audioMode === "evening-text-only";
          return (
            <article
              key={item.id}
              data-testid={`adhkar-item-${item.id}`}
              className={cn(
                "rounded-xl border p-4 transition",
                done ? "ilwir-crystal-subcard-done" : "ilwir-crystal-subcard",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-pearl">{item.title}</h3>
                  <p className="mt-0.5 text-[11px] text-gold-ink">{item.source}</p>
                  <p className="mt-0.5 text-[10px] text-mist">{reciter}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {isTextOnlyEvening ? (
                    <span
                      data-testid={`adhkar-evening-text-only-${item.id}`}
                      className="inline-flex min-h-10 items-center rounded-xl border border-emerald-core/30 bg-emerald-core/10 px-2.5 text-[10px] font-semibold text-emerald-ink"
                    >
                      Read text
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid={`adhkar-speak-${item.id}`}
                      onClick={() => toggleSpeak(item.id, item.arabic)}
                      aria-label={isPlaying ? `Stop reading ${item.title}` : `Listen to ${item.title} by ${reciter}`}
                      aria-pressed={isPlaying}
                      className={cn(
                        "grid h-10 w-10 place-items-center rounded-xl border transition active:scale-[0.95]",
                        isPlaying
                          ? "border-emerald-glow/60 bg-emerald-glow/20 text-emerald-ink"
                          : "border-border bg-card text-mist hover:border-emerald-glow/50 hover:text-pearl",
                      )}
                    >
                      {isLoading ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                      ) : isPlaying ? (
                        <Square className="h-3.5 w-3.5" aria-hidden />
                      ) : (
                        <Volume2 className="h-4 w-4" aria-hidden />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid={`adhkar-count-${item.id}`}
                    onClick={() => increment(item.id, item.targetCount)}
                    aria-label={`${item.title}: ${count} of ${item.targetCount}. Tap to count.`}
                    className={cn(
                      "inline-flex min-h-10 min-w-[74px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold tabular-nums transition active:scale-[0.96]",
                      done
                        ? "border-emerald-glow/60 bg-emerald-glow/20 text-pearl"
                        : "border-border bg-card text-pearl hover:border-emerald-glow/50",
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
                className="mt-3 whitespace-pre-line text-right font-arabic text-lg leading-[2.05] text-pearl sm:text-xl"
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
