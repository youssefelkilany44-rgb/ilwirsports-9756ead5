import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import useEmblaCarousel from "embla-carousel-react";
import {
  ChevronLeft,
  ChevronRight,
  Bookmark,
  BookmarkCheck,
  Share2,
  Volume2,
  Pause,
  Sparkles,
  Swords,
  Trophy,
  Shield,
  Heart,
  Flame,
  BookOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { PremiumSheet } from "@/components/ui/ilwir";
import { tap, transitions } from "@/lib/motion";

export type Dua = {
  id: string;
  slug: string;
  title: string;
  arabic: string;
  transliteration: string | null;
  meaning: string | null;
  category: string | null;
  audio_url?: string | null;
};

export const DUA_CATEGORIES = [
  { key: "all", label: "All", icon: BookOpen },
  { key: "before-match", label: "Before Match", icon: Swords },
  { key: "victory", label: "Victory", icon: Trophy },
  { key: "patience", label: "Patience", icon: Shield },
  { key: "recovery", label: "Recovery", icon: Heart },
  { key: "strength", label: "Strength", icon: Flame },
  { key: "saved", label: "Saved", icon: BookmarkCheck },
] as const;
export type DuaCategoryKey = (typeof DUA_CATEGORIES)[number]["key"];

export type SwipeSensitivity = "low" | "medium" | "high";

// Map sensitivity to embla animation duration — lower = snappier.
// Combined with the underlying drag/inertia, this changes how easily a
// quick flick advances to the next slide.
function sensitivityToDuration(s: SwipeSensitivity): number {
  if (s === "low") return 40;
  if (s === "high") return 16;
  return 25;
}

export function categoryOf(d: Dua): Exclude<DuaCategoryKey, "all" | "saved"> {
  const s = `${d.slug} ${d.category ?? ""} ${d.title}`.toLowerCase();
  if (/victor|after-victor|win\b/.test(s)) return "victory";
  if (/defeat|loss|recover|injur/.test(s)) return "recovery";
  if (/patien/.test(s)) return "patience";
  if (/strength|power/.test(s)) return "strength";
  return "before-match";
}

export function DuaSheet({
  open,
  onClose,
  duas,
  bookmarks,
  initialCategory = "all",
  initialIndex = 0,
  swipeSensitivity = "medium",
  onToggleBookmark,
  onIndexChange,
  onCategoryChange,
}: {
  open: boolean;
  onClose: () => void;
  duas: Dua[];
  bookmarks: Set<string>;
  initialCategory?: DuaCategoryKey;
  initialIndex?: number;
  swipeSensitivity?: SwipeSensitivity;
  onToggleBookmark: (id: string, next: boolean) => void;
  onIndexChange?: (index: number) => void;
  onCategoryChange?: (category: DuaCategoryKey) => void;
}) {
  const [cat, setCat] = useState<DuaCategoryKey>(initialCategory);
  useEffect(() => {
    if (open) setCat(initialCategory);
  }, [open, initialCategory]);

  const filtered = useMemo(() => {
    if (cat === "all") return duas;
    if (cat === "saved") return duas.filter((d) => bookmarks.has(d.id));
    return duas.filter((d) => categoryOf(d) === cat);
  }, [cat, duas, bookmarks]);

  const emblaOptions = useMemo(
    () => ({
      loop: false,
      align: "center" as const,
      duration: sensitivityToDuration(swipeSensitivity),
    }),
    [swipeSensitivity],
  );
  const [emblaRef, embla] = useEmblaCarousel(emblaOptions);
  const [idx, setIdx] = useState(Math.max(0, initialIndex));
  const [progress, setProgress] = useState(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  // Reinit embla when sensitivity changes so option takes effect.
  useEffect(() => {
    if (embla) embla.reInit();
  }, [embla, swipeSensitivity]);

  useEffect(() => {
    if (!embla) return;
    const onSelect = () => {
      const i = embla.selectedScrollSnap();
      setIdx(i);
      setCanPrev(embla.canScrollPrev());
      setCanNext(embla.canScrollNext());
      haptic(10);
      onIndexChange?.(i);
    };
    const onScroll = () => {
      const p = Math.max(0, Math.min(1, embla.scrollProgress()));
      setProgress(p);
    };
    onSelect();
    onScroll();
    embla.on("select", onSelect);
    embla.on("reInit", onSelect);
    embla.on("scroll", onScroll);
    return () => {
      embla.off("select", onSelect);
      embla.off("reInit", onSelect);
      embla.off("scroll", onScroll);
    };
  }, [embla, onIndexChange]);

  // When category changes or sheet opens, jump to the requested index.
  const lastResumeRef = useRef<string>("");
  useEffect(() => {
    if (!embla) return;
    const key = `${cat}:${open ? "1" : "0"}`;
    if (lastResumeRef.current === key) return;
    lastResumeRef.current = key;
    embla.reInit();
    const target =
      open && cat === initialCategory
        ? Math.min(Math.max(0, initialIndex), Math.max(0, filtered.length - 1))
        : 0;
    embla.scrollTo(target, true);
    setIdx(target);
  }, [cat, embla, filtered.length, initialCategory, initialIndex, open]);

  const handleCat = (next: DuaCategoryKey) => {
    const active = cat === next;
    haptic(active ? 4 : 12);
    setCat(next);
    onCategoryChange?.(next);
  };

  // Audio
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  useEffect(() => {
    if (!open) {
      audioRef.current?.pause();
      setPlayingId(null);
    }
  }, [open]);
  const playAudio = (d: Dua) => {
    if (!d.audio_url) return;
    if (playingId === d.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = d.audio_url;
    audioRef.current.onended = () => setPlayingId(null);
    audioRef.current.play().then(() => setPlayingId(d.id)).catch(() => setPlayingId(null));
  };

  const shareDua = async (d: Dua) => {
    const text = `${d.title}\n\n${d.arabic}\n\n${d.transliteration ?? ""}\n\n${d.meaning ?? ""}\n\n— ILWIR Sports`;
    try {
      if (navigator.share) await navigator.share({ title: d.title, text });
      else await navigator.clipboard.writeText(text);
    } catch {}
  };

  const current = filtered[idx];
  const liveAnnouncement = current
    ? `Dua ${idx + 1} of ${filtered.length}: ${current.title}`
    : "";

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-end justify-center bg-onyx/70 backdrop-blur-md sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Sports duas"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 320 }}
            className="relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-[2rem] border-t border-emerald-core/30 bg-gradient-onyx pb-[max(env(safe-area-inset-bottom),1rem)] shadow-emerald-soft sm:rounded-3xl sm:border"
          >
            {/* Ambient glow */}
            <div
              aria-hidden
              className="pointer-events-none absolute -top-24 left-1/2 h-56 w-[120%] -translate-x-1/2 rounded-full bg-emerald-core/20 blur-3xl"
            />
            {/* Drift particles */}
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              {Array.from({ length: 10 }).map((_, i) => (
                <span
                  key={i}
                  className="absolute bottom-0 rounded-full bg-emerald-glow/40"
                  style={{
                    left: `${(i * 11) % 100}%`,
                    width: 2 + (i % 3),
                    height: 2 + (i % 3),
                    animation: `ilwir-float ${14 + i}s linear ${i * 1.2}s infinite`,
                    // @ts-expect-error css var
                    "--tx": `${(i % 2 ? -1 : 1) * 20}px`,
                    boxShadow: "0 0 8px var(--emerald-glow)",
                  }}
                />
              ))}
            </div>

            {/* Live region for screen readers */}
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="sr-only"
            >
              {liveAnnouncement}
            </div>

            {/* Grab handle */}
            <div className="relative z-10 flex justify-center pt-3">
              <div className="h-1 w-12 rounded-full bg-pearl/20" />
            </div>

            <div className="relative z-10 flex items-start justify-between gap-3 px-6 pt-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
                  Sports Duas
                </p>
                <p className="font-display text-lg font-bold text-pearl">Soul before sport</p>
              </div>
              <button
                onClick={() => { haptic(8); onClose(); }}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
                aria-label="Close sports duas"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Categories */}
            <div
              role="tablist"
              aria-label="Dua categories"
              className="relative z-10 mt-4 flex gap-2 overflow-x-auto px-6 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {DUA_CATEGORIES.map((c) => {
                const Icon = c.icon;
                const count =
                  c.key === "all"
                    ? duas.length
                    : c.key === "saved"
                      ? bookmarks.size
                      : duas.filter((d) => categoryOf(d) === c.key).length;
                const active = cat === c.key;
                return (
                  <button
                    key={c.key}
                    role="tab"
                    onClick={() => handleCat(c.key)}
                    className={cn(
                      "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] transition",
                      active
                        ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                        : "border-border bg-card text-mist hover:border-emerald-core/30",
                    )}
                    aria-selected={active}
                    aria-label={`${c.label} category, ${count} dua${count === 1 ? "" : "s"}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {c.label}
                    <span className="text-pearl/40">·{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Cards */}
            <div className="relative z-10 mt-2 flex-1 overflow-hidden">
              {filtered.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <Sparkles className="mx-auto h-8 w-8 text-mist" />
                  <p className="mt-3 font-display text-base font-bold text-pearl">
                    Nothing here yet
                  </p>
                  <p className="mt-1 text-[12px] text-mist">
                    {cat === "saved"
                      ? "Bookmark a dua to find it here later."
                      : "More duas in this category are coming soon."}
                  </p>
                </div>
              ) : (
                <div
                  ref={emblaRef}
                  className="overflow-hidden"
                  role="region"
                  aria-roledescription="carousel"
                  aria-label="Swipe between duas"
                >
                  <div className="flex">
                    {filtered.map((d, i) => {
                      const saved = bookmarks.has(d.id);
                      const playing = playingId === d.id;
                      return (
                        <div
                          key={d.id}
                          role="group"
                          aria-roledescription="slide"
                          aria-label={`${i + 1} of ${filtered.length}: ${d.title}`}
                          className="min-w-0 shrink-0 grow-0 basis-full px-6 py-4"
                        >
                          <motion.article
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35 }}
                            className="relative overflow-hidden rounded-3xl border border-emerald-core/30 bg-card/60 p-5 backdrop-blur-sm"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 text-emerald-glow">
                                <Sparkles className="h-4 w-4" />
                                <span className="text-[10px] font-bold uppercase tracking-[0.3em]">
                                  {d.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {d.audio_url && (
                                  <button
                                    onClick={() => { haptic(10); playAudio(d); }}
                                    className={cn(
                                      "grid h-8 w-8 place-items-center rounded-full border transition",
                                      playing
                                        ? "border-emerald-core/50 bg-emerald-core/20 text-emerald-glow"
                                        : "border-border bg-card text-mist",
                                    )}
                                    aria-label={playing ? `Pause audio for ${d.title}` : `Play audio for ${d.title}`}
                                  >
                                    {playing ? (
                                      <Pause className="h-4 w-4" />
                                    ) : (
                                      <Volume2 className="h-4 w-4" />
                                    )}
                                  </button>
                                )}
                                <button
                                  onClick={() => { haptic(8); shareDua(d); }}
                                  className="grid h-8 w-8 place-items-center rounded-full border border-border bg-card text-mist"
                                  aria-label={`Share ${d.title}`}
                                >
                                  <Share2 className="h-4 w-4" />
                                </button>
                                <button
                                  onClick={() => { haptic(saved ? 6 : [10, 30, 14]); onToggleBookmark(d.id, !saved); }}
                                  className={cn(
                                    "grid h-8 w-8 place-items-center rounded-full border transition",
                                    saved
                                      ? "border-gold/50 bg-gold/15 text-gold"
                                      : "border-border bg-card text-mist",
                                  )}
                                  aria-pressed={saved}
                                  aria-label={saved ? `Remove bookmark from ${d.title}` : `Save ${d.title} to bookmarks`}
                                >
                                  {saved ? (
                                    <BookmarkCheck className="h-4 w-4" />
                                  ) : (
                                    <Bookmark className="h-4 w-4" />
                                  )}
                                </button>
                              </div>
                            </div>

                            <p
                              dir="rtl"
                              lang="ar"
                              className="mt-6 text-right font-arabic text-3xl leading-loose text-pearl"
                            >
                              {d.arabic}
                            </p>
                            {d.transliteration && (
                              <p className="mt-4 text-[13px] italic leading-relaxed text-pearl/80">
                                {d.transliteration}
                              </p>
                            )}
                            {d.meaning && (
                              <p className="mt-3 text-[13px] leading-relaxed text-mist">
                                {d.meaning}
                              </p>
                            )}
                          </motion.article>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Pager */}
            {filtered.length > 0 && (
              <div className="relative z-10 px-6 pt-2">
                {/* Progress rail */}
                <div
                  className="relative h-[3px] w-full overflow-hidden rounded-full bg-pearl/10"
                  role="progressbar"
                  aria-label="Swipe progress through duas"
                  aria-valuemin={1}
                  aria-valuemax={filtered.length}
                  aria-valuenow={idx + 1}
                  aria-valuetext={`Dua ${idx + 1} of ${filtered.length}`}
                >
                  {/* Snap ticks */}
                  <div aria-hidden className="absolute inset-0 flex">
                    {filtered.map((_, i) => (
                      <div
                        key={i}
                        className="flex-1 border-r border-onyx/60 last:border-r-0"
                      />
                    ))}
                  </div>
                  {/* Continuous swipe progress */}
                  <motion.div
                    aria-hidden
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow shadow-[0_0_8px_var(--emerald-glow)]"
                    style={{
                      width: `${
                        filtered.length > 1
                          ? Math.max(6, progress * 100)
                          : 100
                      }%`,
                    }}
                    transition={{ type: "tween", duration: 0.15 }}
                  />
                </div>

                <div className="mt-3 flex items-center justify-between gap-3">
                  <button
                    onClick={() => { haptic(12); embla?.scrollPrev(); }}
                    disabled={!canPrev}
                    className="group flex min-w-0 max-w-[40%] items-center gap-2 rounded-full border border-border bg-card px-2 py-1.5 text-left text-mist transition disabled:opacity-30 enabled:hover:border-emerald-core/40"
                    aria-label={
                      canPrev && filtered[idx - 1]
                        ? `Previous dua: ${filtered[idx - 1]?.title}`
                        : "Previous dua"
                    }
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-onyx/60 text-mist group-enabled:group-hover:text-emerald-glow">
                      <ChevronLeft className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0 truncate text-[10px] font-bold uppercase tracking-[0.18em]" aria-hidden>
                      {canPrev ? filtered[idx - 1]?.title : "Start"}
                    </span>
                  </button>

                  <span
                    className="shrink-0 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow"
                    aria-label={`Dua ${idx + 1} of ${filtered.length}`}
                  >
                    {idx + 1}/{filtered.length}
                  </span>

                  <button
                    onClick={() => { haptic(12); embla?.scrollNext(); }}
                    disabled={!canNext}
                    className="group flex min-w-0 max-w-[40%] items-center justify-end gap-2 rounded-full border border-border bg-card px-2 py-1.5 text-right text-mist transition disabled:opacity-30 enabled:hover:border-emerald-core/40"
                    aria-label={
                      canNext && filtered[idx + 1]
                        ? `Next dua: ${filtered[idx + 1]?.title}`
                        : "Next dua"
                    }
                  >
                    <span className="min-w-0 truncate text-[10px] font-bold uppercase tracking-[0.18em]" aria-hidden>
                      {canNext ? filtered[idx + 1]?.title : "End"}
                    </span>
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-onyx/60 text-mist group-enabled:group-hover:text-emerald-glow">
                      <ChevronRight className="h-4 w-4" aria-hidden />
                    </span>
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
