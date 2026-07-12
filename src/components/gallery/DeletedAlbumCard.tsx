import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { RotateCcw, Trash2, Loader2, Clock, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { SmartImage } from "@/components/SmartImage";
import { DynamicCover } from "@/components/gallery/DynamicCover";
import {
  restoreAlbum,
  purgeAlbum,
  softDeleteAlbum,
  getAlbumMediaCount,
  type Album,
} from "@/lib/gallery";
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

function daysLeft(purgeAfter?: string | null): number | null {
  if (!purgeAfter) return null;
  const ms = new Date(purgeAfter).getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)));
}

export function DeletedAlbumCard({
  album,
  onRestored,
  onPurged,
  delay,
}: {
  album: Album;
  onRestored: () => void;
  onPurged: () => void;
  delay: number;
}) {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<"none" | "restore" | "purge">("none");
  const [confirm, setConfirm] = useState<null | "restore" | "purge">(null);

  useEffect(() => {
    getAlbumMediaCount(album.id)
      .then(setCount)
      .catch(() => setCount(0));
  }, [album.id]);

  const remaining = daysLeft(album.purge_after);

  const doRestore = async () => {
    setBusy("restore");
    try {
      await restoreAlbum(album.id);
      haptic(18);
      toast.success("Album restored", {
        action: {
          label: "Undo",
          onClick: async () => {
            try {
              await softDeleteAlbum(album.id);
              toast.success("Moved back to Recently Deleted");
            } catch (e) {
              toast.error((e as Error).message);
            }
          },
        },
      });
      onRestored();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("none");
      setConfirm(null);
    }
  };

  // Deferred purge so the user has a real undo window.
  const doPurge = () => {
    setBusy("purge");
    setConfirm(null);
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      try {
        await purgeAlbum(album.id);
      } catch (e) {
        toast.error((e as Error).message);
      }
    }, 5000);
    haptic([12, 60, 24]);
    toast(`"${album.title}" will be deleted forever`, {
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          cancelled = true;
          window.clearTimeout(timer);
          toast.success("Cancelled");
          setBusy("none");
        },
      },
    });
    // Optimistically remove from the parent list.
    onPurged();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-[28px] border border-rose-400/25 bg-card/60 shadow-elegant"
    >
      <div className="relative aspect-[4/3] overflow-hidden">
        {album.cover_url ? (
          <SmartImage
            src={album.cover_url}
            alt={album.title}
            width={320}
            sizes="(max-width: 640px) 50vw, 320px"
            surface="gallery-albums"
            className="h-full w-full object-cover grayscale-[40%] opacity-80"
          />
        ) : (
          <DynamicCover
            seed={album.cover_seed ?? album.id}
            albumType={album.album_type}
            sport={album.sport}
            title={album.title}
            itemCount={count ?? 0}
          />
        )}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent"
        />
        {remaining !== null && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border border-rose-400/40 bg-black/60 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-rose-200 backdrop-blur-md">
            <Clock className="h-2.5 w-2.5" />
            {remaining === 0 ? "Purging soon" : `${remaining}d left`}
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 p-3">
          <p className="line-clamp-1 font-display text-sm font-bold text-pearl drop-shadow">
            {album.title}
          </p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-pearl/80">
            <ImageIcon className="h-2.5 w-2.5" />
            {count ?? "…"} item{count === 1 ? "" : "s"}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 border-t border-rose-400/15 bg-onyx/60 p-2.5">
        <button
          onClick={() => setConfirm("restore")}
          disabled={busy !== "none"}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-glow transition active:scale-[0.98] disabled:opacity-50"
        >
          {busy === "restore" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5" />
          )}
          Restore
        </button>
        <button
          onClick={() => setConfirm("purge")}
          disabled={busy !== "none"}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-rose-200 transition active:scale-[0.98] disabled:opacity-50"
        >
          {busy === "purge" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
          Delete forever
        </button>
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent className="border-border/60 bg-onyx/95 text-pearl backdrop-blur-xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {confirm === "restore"
                ? `Restore "${album.title}"?`
                : `Permanently delete "${album.title}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-mist">
              {confirm === "restore"
                ? "This album will move back to your active gallery. You can undo from the toast."
                : `This will remove ${count ?? "all"} media item${count === 1 ? "" : "s"} forever. You'll have 5 seconds to undo.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border/50 bg-card/40 text-pearl hover:bg-card/60">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirm === "restore" ? doRestore : doPurge}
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
    </motion.div>
  );
}
