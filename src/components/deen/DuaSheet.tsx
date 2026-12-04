import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight, Bookmark, BookmarkCheck, Share2, Volume2, Pause, Swords, Trophy, Shield, Heart, Flame, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { PremiumSheet } from "@/components/ui/ilwir";
import { buildDuaSearchIndex, resolveDuaSelectionIndex, searchDuas } from "@/lib/dua-search";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";
import { copyTextWithFallback } from "@/lib/clipboard";
import { toast } from "sonner";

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
  initialDuaId,
  swipeSensitivity = "medium",
  onToggleBookmark,
  onPositionChange,
}: {
  open: boolean;
  onClose: () => void;
  duas: Dua[];
  bookmarks: Set<string>;
  initialCategory?: DuaCategoryKey;
  initialIndex?: number;
  initialDuaId?: string;
  swipeSensitivity?: SwipeSensitivity;
  onToggleBookmark: (id: string, next: boolean) => void;
  onPositionChange?: (category: DuaCategoryKey, index: number, id: string | null) => void;
}) {
  const { t, dir } = useI18n();
  const categoryLabel = (key: DuaCategoryKey) => t("deen.dua.category." + key);
  const [cat, setCat] = useState<DuaCategoryKey>(initialCategory);
  const [query, setQuery] = useState("");
  const itemsForCategory = useCallback(
    (category: DuaCategoryKey) => {
      if (category === "all") return duas;
      if (category === "saved") return duas.filter((d) => bookmarks.has(d.id));
      return duas.filter((d) => categoryOf(d) === category);
    },
    [duas, bookmarks],
  );
  const categoryItems = useMemo(() => itemsForCategory(cat), [cat, itemsForCategory]);
  const [selectionId, setSelectionId] = useState<string | null>(() => {
    const index = resolveDuaSelectionIndex(categoryItems, initialDuaId, initialIndex);
    return categoryItems[index]?.id ?? null;
  });
  // Search only loaded content; no network or analytics per keystroke.
  const searchIndex = useMemo(
    () => buildDuaSearchIndex(duas, (dua) => {
      const category = categoryOf(dua);
      return [category, t("deen.dua.category." + category)];
    }),
    [duas, t],
  );
  const searchResults = useMemo(() => searchDuas(searchIndex, query), [searchIndex, query]);
  const searching = query.trim().length > 0;
  const filtered = useMemo(() => {
    if (!searching) return categoryItems;
    const ids = new Set(categoryItems.map((dua) => dua.id));
    return searchResults.filter((dua) => ids.has(dua.id));
  }, [searching, categoryItems, searchResults]);
  const idx = resolveDuaSelectionIndex(filtered, selectionId);
  const filteredIds = JSON.stringify(filtered.map((dua) => dua.id));
  const canPrev = idx > 0;
  const canNext = idx >= 0 && idx + 1 < filtered.length;

  const emblaOptions = useMemo(
    () => ({
      loop: false,
      align: "center" as const,
      direction: dir,
      duration: sensitivityToDuration(swipeSensitivity),
      // A slide-list mutation must not persist a search result index.
      watchSlides: false,
    }),
    [dir, swipeSensitivity],
  );
  const [emblaRef, embla] = useEmblaCarousel(emblaOptions);
  const [progress, setProgress] = useState(0);
  const viewRef = useRef({ open, filtered, idx, cat, categoryItems, onPositionChange });
  const syncing = useRef(false);
  const previousSlides = useRef<{ embla: typeof embla; ids: string } | null>(null);
  useLayoutEffect(() => {
    viewRef.current = { open, filtered, idx, cat, categoryItems, onPositionChange };
  });
  const synchronize = useCallback((reinitialize: boolean) => {
    if (!embla || syncing.current || !viewRef.current.open) return;
    syncing.current = true;
    try {
      if (reinitialize) embla.reInit();
      const target = viewRef.current.idx;
      if (target >= 0 && embla.selectedScrollSnap() !== target) embla.scrollTo(target, true);
      setProgress(Math.max(0, Math.min(1, embla.scrollProgress())));
    } finally {
      syncing.current = false;
    }
  }, [embla]);

  useLayoutEffect(() => {
    if (!embla) return;
    const onSelect = () => {
      const view = viewRef.current;
      if (syncing.current || !view.open) return;
      const nextIndex = embla.selectedScrollSnap();
      const next = view.filtered[nextIndex];
      if (!next || nextIndex === view.idx || embla.slideNodes()[nextIndex]?.dataset.duaId !== next.id) return;
      const canonicalIndex = view.categoryItems.findIndex((dua) => dua.id === next.id);
      if (canonicalIndex < 0) return;
      viewRef.current = { ...view, idx: nextIndex };
      setSelectionId(next.id);
      haptic(10);
      view.onPositionChange?.(view.cat, canonicalIndex, next.id);
    };
    const onReInit = () => synchronize(false);
    const onScroll = () => setProgress(Math.max(0, Math.min(1, embla.scrollProgress())));
    embla.on("select", onSelect);
    embla.on("reInit", onReInit);
    embla.on("scroll", onScroll);
    return () => {
      embla.off("select", onSelect);
      embla.off("reInit", onReInit);
      embla.off("scroll", onScroll);
    };
  }, [embla, synchronize]);
  useLayoutEffect(() => {
    if (!embla || !open) return;
    const reinitialize = previousSlides.current?.embla !== embla || previousSlides.current?.ids !== filteredIds;
    previousSlides.current = { embla, ids: filteredIds };
    synchronize(reinitialize);
  }, [embla, open, filteredIds, idx, synchronize]);

  const handleCat = (next: DuaCategoryKey) => {
    if (cat === next) return;
    const items = itemsForCategory(next);
    const ids = new Set(items.map((dua) => dua.id));
    const visible = searching ? searchResults.filter((dua) => ids.has(dua.id)) : items;
    const selected = visible[resolveDuaSelectionIndex(visible, selectionId)] ?? items[0];
    setCat(next);
    setSelectionId(selected?.id ?? null);
    haptic(12);
    onPositionChange?.(next, Math.max(0, items.findIndex((dua) => dua.id === selected?.id)), selected?.id ?? null);
  };

  // A pending play may resolve after close, a new play, or an account change.
  const audioRef = useRef<{ audio: HTMLAudioElement; id: string } | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const disposeAudio = useCallback(() => {
    const active = audioRef.current;
    audioRef.current = null;
    if (!active) return;
    active.audio.onended = null;
    active.audio.onerror = null;
    active.audio.pause();
    active.audio.removeAttribute("src");
    active.audio.load();
  }, []);
  useEffect(() => () => disposeAudio(), [disposeAudio]);
  useEffect(() => {
    if (!open || (audioRef.current && !filtered.some((dua) => dua.id === audioRef.current?.id))) {
      disposeAudio();
      setPlayingId(null);
    }
  }, [open, filtered, disposeAudio]);
  const playAudio = (d: Dua) => {
    if (!open || !d.audio_url) return;
    const same = audioRef.current?.id === d.id;
    disposeAudio();
    setPlayingId(null);
    if (same) return;
    const audio = new Audio(d.audio_url);
    const active = { audio, id: d.id };
    audioRef.current = active;
    const finish = () => {
      if (audioRef.current !== active) return;
      disposeAudio();
      setPlayingId(null);
    };
    audio.onended = finish;
    audio.onerror = finish;
    void audio.play().then(() => {
      if (audioRef.current === active) setPlayingId(d.id);
    }).catch(finish);
  };

  const shareDua = async (d: Dua) => {
    const text = `${d.title}\n\n${d.arabic}\n\n${d.transliteration ?? ""}\n\n${d.meaning ?? ""}\n\n— ILWIR Sports`;
    // C2-04: Web Share when the device has it; otherwise copy with a toast. A
    // dismissed share sheet is not an error, and a failed copy says so.
    if (navigator.share) {
      try {
        await navigator.share({ title: d.title, text });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        await copyDuaText(text);
      }
      return;
    }
    await copyDuaText(text);
  };
  const copyDuaText = async (text: string) => {
    const copied = await copyTextWithFallback(text);
    if (copied) toast.success("Copied to clipboard");
    else toast.error("Could not copy. Select the text and copy it by hand.");
  };

  const current = filtered[idx];
  const liveAnnouncement = current ? t("deen.dua.position", { current: idx + 1, total: filtered.length }) + ": " + current.title : searching ? t("deen.dua.noSearchResults") : "";

  return (
    <PremiumSheet
      open={open}
      onClose={onClose}
      tone="emerald"
      className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden p-0 pb-[max(env(safe-area-inset-bottom),1rem)]"
    >
      {/* Static gold halo (drift particles removed for stability) */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -bottom-10 left-1/2 h-40 w-[120%] -translate-x-1/2 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(closest-side, oklch(0.78 0.17 156 / 0.10), transparent 70%)",
          }}
        />
      </div>

      {/* Live region for screen readers */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Grab handle */}
      <div className="relative z-10 flex justify-center pt-3">
        <div className="h-1 w-12 rounded-full bg-pearl/20" />
      </div>

      <div className="relative z-10 px-6 pe-14 pt-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          {t("deen.dua.sportsDuas")}
        </p>
        <p className="font-display text-lg font-bold text-pearl">{t("deen.dua.soulBeforeSport")}</p>
        <span aria-hidden className="mt-3 block h-px w-12 rounded-full bg-gradient-emerald" />
      </div>

      <div className="relative z-10 mt-4 flex items-center gap-2 px-6">
        <input
          type="search"
          value={query}
          maxLength={120}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={t("deen.dua.searchLabel")}
          placeholder={t("deen.dua.searchPlaceholder")}
          dir="auto"
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-border bg-card px-3 text-sm text-pearl placeholder:text-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="min-h-11 rounded-xl border border-border px-3 text-xs text-mist focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {t("deen.dua.clearSearch")}
          </button>
        )}
      </div>

      {/* Categories */}
      <div
        role="tablist"
        aria-label={t("deen.dua.categories")}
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
              aria-label={t("deen.dua.categoryAria", { category: categoryLabel(c.key), count })}
            >
              <Icon className="h-3.5 w-3.5" />
              {categoryLabel(c.key)}
              <span className="text-pearl">·{count}</span>
            </button>
          );
        })}
      </div>

      {/* Cards */}
      <div className="relative z-10 mt-2 flex-1 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <DiamondIcon className="mx-auto h-8 w-8 text-mist" />
            <p className="mt-3 font-display text-base font-bold text-pearl">{t(searching ? "deen.dua.noSearchResults" : "deen.dua.nothingYet")}</p>
            <p className="mt-1 text-[12px] text-mist">
              {searching
                ? t("deen.dua.searchHint")
                : cat === "saved"
                  ? t("deen.dua.bookmarkEmpty")
                  : t("deen.dua.categoryEmpty")}
            </p>
          </div>
        ) : (
          <div
            ref={emblaRef}
            dir={dir}
            className="overflow-hidden"
            role="region"
            aria-roledescription="carousel"
            aria-label={t("deen.dua.swipeBetween")}
          >
            <div className="flex">
              {filtered.map((d, i) => {
                const saved = bookmarks.has(d.id);
                const playing = playingId === d.id;
                return (
                  <div
                    key={d.id}
                    data-dua-id={d.id}
                    inert={i !== idx}
                    aria-hidden={i !== idx}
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
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2 text-emerald-glow">
                          <DiamondIcon className="h-4 w-4 shrink-0" />
                          <span className="min-w-0 break-words text-[10px] font-bold uppercase tracking-[0.22em] rtl:normal-case rtl:tracking-normal">
                            {d.title}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {d.audio_url && (
                            <button
                              onClick={() => {
                                haptic(10);
                                playAudio(d);
                              }}
                              className={cn(
                                "grid h-11 w-11 place-items-center rounded-full border transition",
                                playing
                                  ? "border-emerald-core/50 bg-emerald-core/20 text-emerald-glow"
                                  : "border-border bg-card text-mist",
                              )}
                              aria-label={
                                t(playing ? "deen.dua.pauseAudio" : "deen.dua.playAudio", { name: d.title })
                              }
                            >
                              {playing ? (
                                <Pause className="h-4 w-4" />
                              ) : (
                                <Volume2 className="h-4 w-4" />
                              )}
                            </button>
                          )}
                          <button
                            onClick={() => {
                              haptic(8);
                              shareDua(d);
                            }}
                            className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl"
                            aria-label={t("deen.dua.share", { name: d.title })}
                          >
                            <Share2 className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => {
                              haptic(saved ? 6 : [10, 30, 14]);
                              onToggleBookmark(d.id, !saved);
                            }}
                            className={cn(
                              "grid h-11 w-11 place-items-center rounded-full border transition",
                              saved
                                ? "border-gold/50 bg-gold/15 text-gold"
                                : "border-border bg-card text-mist hover:text-pearl",
                            )}
                            aria-pressed={saved}
                            aria-label={
                              saved
                                ? t("deen.dua.removeBookmark", { name: d.title })
                                : t("deen.dua.saveBookmark", { name: d.title })
                            }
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
                        <p className="mt-3 text-[13px] leading-relaxed text-mist">{d.meaning}</p>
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
            aria-label={t("deen.dua.swipeProgress")}
            aria-valuemin={1}
            aria-valuemax={filtered.length}
            aria-valuenow={idx + 1}
            aria-valuetext={t("deen.dua.position", { current: idx + 1, total: filtered.length })}
          >
            {/* Snap ticks */}
            <div aria-hidden className="absolute inset-0 flex">
              {filtered.map((_, i) => (
                <div key={i} className="flex-1 border-r border-onyx/60 last:border-r-0" />
              ))}
            </div>
            {/* Continuous swipe progress */}
            <motion.div
              aria-hidden
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow shadow-[0_0_8px_var(--emerald-glow)]"
              style={{
                width: `${filtered.length > 1 ? Math.max(6, progress * 100) : 100}%`,
              }}
              transition={{ type: "tween", duration: 0.15 }}
            />
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <button
              onClick={() => {
                haptic(12);
                embla?.scrollPrev();
              }}
              disabled={!embla || !canPrev}
              className="group flex min-w-0 max-w-[40%] items-center gap-2 rounded-full border border-border bg-card px-2 py-1.5 text-left text-mist transition disabled:opacity-30 enabled:hover:border-emerald-core/40"
              aria-label={
                canPrev && filtered[idx - 1]
                  ? t("deen.dua.previousNamed", { name: filtered[idx - 1]?.title })
                  : t("deen.dua.previous")
              }
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-onyx/60 text-mist group-enabled:group-hover:text-emerald-glow">
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
              </span>
              <span
                className="min-w-0 truncate text-[10px] font-bold uppercase tracking-[0.18em]"
                aria-hidden
              >
                {canPrev ? filtered[idx - 1]?.title : t("deen.dua.start")}
              </span>
            </button>

            <span
              className="shrink-0 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow"
              aria-label={t("deen.dua.position", { current: idx + 1, total: filtered.length })}
            >
              {idx + 1}/{filtered.length}
            </span>

            <button
              onClick={() => {
                haptic(12);
                embla?.scrollNext();
              }}
              disabled={!embla || !canNext}
              className="group flex min-w-0 max-w-[40%] items-center justify-end gap-2 rounded-full border border-border bg-card px-2 py-1.5 text-right text-mist transition disabled:opacity-30 enabled:hover:border-emerald-core/40"
              aria-label={
                canNext && filtered[idx + 1] ? t("deen.dua.nextNamed", { name: filtered[idx + 1]?.title }) : t("deen.dua.next")
              }
            >
              <span
                className="min-w-0 truncate text-[10px] font-bold uppercase tracking-[0.18em]"
                aria-hidden
              >
                {canNext ? filtered[idx + 1]?.title : t("deen.dua.end")}
              </span>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-border bg-onyx/60 text-mist group-enabled:group-hover:text-emerald-glow">
                <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden />
              </span>
            </button>
          </div>
        </div>
      )}
    </PremiumSheet>
  );
}
