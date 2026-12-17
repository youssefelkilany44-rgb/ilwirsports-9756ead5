import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownAZ,
  ArrowUpAZ,
  Calendar,
  CheckCircle2,
  Circle,
  Loader2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  listAlbumsByScopePage,
  bulkRestoreAlbums,
  bulkPurgeAlbums,
  softDeleteAlbum,
  refreshSignedAlbumCovers,
  GALLERY_RESIGN_INTERVAL_MS,
  type Album,
  type AlbumLifecycleScope,
  type AlbumSort,
} from "@/lib/gallery";
import { Skeleton } from "@/components/ui/skeleton";
import { haptic } from "@/lib/haptics";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type SortOption = { key: AlbumSort; label: string; icon: React.ElementType };
const SORTS: SortOption[] = [
  { key: "recent", label: "Newest", icon: Calendar },
  { key: "oldest", label: "Oldest", icon: Calendar },
  { key: "title_asc", label: "A→Z", icon: ArrowDownAZ },
  { key: "title_desc", label: "Z→A", icon: ArrowUpAZ },
];

const PAGE_SIZE = 24;

export function AlbumGridInfinite({
  scope,
  renderItem,
  emptyState,
  onChanged,
  filter,
}: {
  scope: AlbumLifecycleScope;
  renderItem: (album: Album, index: number) => React.ReactNode;
  emptyState: React.ReactNode;
  /** Optional client-side filter (applied to currently loaded pages). */
  filter?: (album: Album) => boolean;
  /** Called when bulk actions mutate albums so parents can refresh counts/etc. */
  onChanged?: () => void;
}) {
  const [sort, setSort] = useState<AlbumSort>("recent");
  const [items, setItems] = useState<Album[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<null | "restore" | "purge">(null);
  const [busy, setBusy] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reset on scope or sort change.
  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setCursor(null);
    setDone(false);
    setSelected(new Set());
    setSelectMode(false);
    listAlbumsByScopePage({ scope, sort, limit: PAGE_SIZE })
      .then((p) => {
        if (cancelled) return;
        setItems(p.items);
        setCursor(p.nextCursor);
        setDone(!p.nextCursor);
      })
      .catch((e) => {
        if (cancelled) return;
        toast.error((e as Error).message);
        setItems([]);
        setDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, sort]);

  // Signed cover links are short-lived: re-sign them while the grid stays open.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = itemsRef.current;
      if (!current?.length) return;
      refreshSignedAlbumCovers(current)
        .then((next) => {
          const covers = new Map(next.map((a) => [a.id, a.cover_url]));
          setItems((s) => s?.map((a) => (covers.has(a.id) ? { ...a, cover_url: covers.get(a.id) ?? null } : a)) ?? s);
        })
        .catch(() => {});
    }, GALLERY_RESIGN_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore || done || !cursor) return;
    setLoadingMore(true);
    try {
      const p = await listAlbumsByScopePage({ scope, sort, limit: PAGE_SIZE, cursor });
      setItems((prev) => [...(prev ?? []), ...p.items]);
      setCursor(p.nextCursor);
      setDone(!p.nextCursor);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoadingMore(false);
    }
  }, [cursor, done, loadingMore, scope, sort]);

  useEffect(() => {
    if (!sentinelRef.current) return;
    const el = sentinelRef.current;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && loadMore()),
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allOnPageSelected = useMemo(
    () => !!items?.length && items.every((a) => selected.has(a.id)),
    [items, selected],
  );

  const selectAll = () => {
    if (!items) return;
    setSelected(allOnPageSelected ? new Set() : new Set(items.map((a) => a.id)));
  };

  const exitSelect = () => {
    setSelectMode(false);
    setSelected(new Set());
  };

  // Bulk actions (used for the deleted scope).
  const doBulkRestore = async () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    setBusy(true);
    const snapshot = items;
    // Optimistic: remove from view
    setItems((prev) => prev?.filter((a) => !selected.has(a.id)) ?? prev);
    try {
      await bulkRestoreAlbums(ids);
      haptic(20);
      toast.success(`${ids.length} album${ids.length === 1 ? "" : "s"} restored`, {
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              for (const id of ids) await softDeleteAlbum(id);
              toast.success("Restore undone");
              onChanged?.();
            } catch (e) {
              toast.error((e as Error).message);
            }
          },
        },
      });
      exitSelect();
      onChanged?.();
    } catch (e) {
      setItems(snapshot ?? null);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const doBulkPurge = async () => {
    const ids = Array.from(selected);
    if (!ids.length) return;
    setBusy(true);
    const snapshot = items;
    setItems((prev) => prev?.filter((a) => !selected.has(a.id)) ?? prev);
    // Schedule actual purge after a short undo window
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        await bulkPurgeAlbums(ids);
        onChanged?.();
      } catch (e) {
        setItems(snapshot ?? null);
        toast.error((e as Error).message);
      }
    }, 5000);
    haptic([12, 50, 24]);
    toast(`${ids.length} album${ids.length === 1 ? "" : "s"} will be deleted forever`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          cancelled = true;
          window.clearTimeout(timer);
          setItems(snapshot ?? null);
          toast.success("Cancelled");
        },
      },
    });
    exitSelect();
    setBusy(false);
    setConfirm(null);
  };

  // Loading skeleton
  if (items === null) {
    return (
      <>
        <SortBar sort={sort} onChange={setSort} disabled />
        <div className="grid grid-cols-2 gap-3 px-1">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="aspect-[4/5] rounded-3xl bg-card/60" />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-1 pb-2">
        <SortBar sort={sort} onChange={setSort} />
        <div className="flex items-center gap-2">
          {items.length > 0 && scope === "deleted" && (
            <button
              onClick={() => (selectMode ? exitSelect() : setSelectMode(true))}
              className={`rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] transition ${
                selectMode
                  ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow"
                  : "border-border/50 bg-card/50 text-mist hover:text-pearl"
              }`}
            >
              {selectMode ? "Done" : "Select"}
            </button>
          )}
        </div>
      </div>

      {selectMode && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-border/50 bg-card/60 px-3 py-2 backdrop-blur">
          <button
            onClick={selectAll}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-pearl"
          >
            {allOnPageSelected ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" />
            ) : (
              <Circle className="h-3.5 w-3.5 text-mist" />
            )}
            {selected.size > 0 ? `${selected.size} selected` : "Select all"}
          </button>
          <button
            onClick={exitSelect}
            className="grid h-7 w-7 place-items-center rounded-full border border-border/50 bg-card/40 text-mist"
            aria-label="Exit selection"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {(() => {
        const visible = filter ? items.filter(filter) : items;
        if (visible.length === 0) return emptyState;
        return (
          <div className="grid grid-cols-2 gap-3">
            {visible.map((a, i) => {
              const isSel = selected.has(a.id);
              return (
                <div key={a.id} className="relative">
                  {selectMode && (
                    <button
                      onClick={() => {
                        toggleSelect(a.id);
                        haptic(8);
                      }}
                      className="absolute inset-0 z-30 rounded-[28px]"
                      aria-pressed={isSel}
                      aria-label={isSel ? "Deselect album" : "Select album"}
                    />
                  )}
                  {selectMode && (
                    <span
                      className={`pointer-events-none absolute right-3 top-3 z-30 grid h-7 w-7 place-items-center rounded-full border-2 backdrop-blur-md transition ${
                        isSel
                          ? "border-emerald-glow bg-emerald-glow text-onyx"
                          : "border-pearl/80 bg-black/40 text-transparent"
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  )}
                  {selectMode && isSel && (
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 z-20 rounded-[28px] ring-2 ring-emerald-glow/80 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]"
                    />
                  )}
                  <div className={selectMode ? "pointer-events-none" : ""}>{renderItem(a, i)}</div>
                </div>
              );
            })}
          </div>
        );
      })()}

      {/* Sentinel for infinite scroll */}
      {!done && items.length > 0 && (
        <div ref={sentinelRef} className="flex h-16 items-center justify-center">
          {loadingMore && <Loader2 className="h-4 w-4 animate-spin text-mist" />}
        </div>
      )}
      {done && items.length >= PAGE_SIZE && (
        <p className="py-4 text-center text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
          End of memories
        </p>
      )}

      {/* Floating bulk action bar (deleted scope only) */}
      <AnimatePresence>
        {selectMode && scope === "deleted" && selected.size > 0 && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-3 z-50 flex items-center justify-between gap-2 rounded-full border border-border/60 bg-onyx/90 p-2 shadow-elegant backdrop-blur-xl"
            style={{
              bottom: "calc(var(--bottom-nav-h, 4.5rem) + env(safe-area-inset-bottom) + 0.75rem)",
            }}
          >
            <span className="pl-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-pearl">
              {selected.size} selected
            </span>
            <div className="flex items-center gap-1.5">
              <button
                disabled={busy}
                onClick={() => setConfirm("restore")}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-glow disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restore
              </button>
              <button
                disabled={busy}
                onClick={() => setConfirm("purge")}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-400/50 bg-rose-500/15 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-rose-200 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete forever
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent className="border-border/60 bg-onyx/95 text-pearl backdrop-blur-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {confirm === "restore"
                ? `Restore ${selected.size} album${selected.size === 1 ? "" : "s"}?`
                : `Permanently delete ${selected.size} album${selected.size === 1 ? "" : "s"}?`}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-mist">
              {confirm === "restore"
                ? "They'll move back to your active gallery. You can undo from the toast for a few seconds."
                : "This cannot be undone after the short undo window. Media files will be removed too."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border/50 bg-card/40 text-pearl hover:bg-card/60">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirm === "restore" ? doBulkRestore : doBulkPurge}
              className={
                confirm === "purge"
                  ? "bg-rose-500 text-white hover:bg-rose-500/90"
                  : "bg-emerald-core text-onyx hover:bg-emerald-core/90"
              }
            >
              {confirm === "restore" ? "Restore" : "Delete forever"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function SortBar({
  sort,
  onChange,
  disabled,
}: {
  sort: AlbumSort;
  onChange: (s: AlbumSort) => void;
  disabled?: boolean;
}) {
  return (
    <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
      {SORTS.map((s) => {
        const Icon = s.icon;
        const active = sort === s.key;
        return (
          <button
            key={s.key}
            disabled={disabled}
            onClick={() => onChange(s.key)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] transition ${
              active
                ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow"
                : "border-border/50 bg-card/40 text-mist hover:text-pearl"
            } ${disabled ? "opacity-50" : ""}`}
          >
            <Icon className="h-3 w-3" />
            {s.label}
          </button>
        );
      })}
    </div>
  );
}
