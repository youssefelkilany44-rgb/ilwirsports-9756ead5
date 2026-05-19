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
  const [confirmPurge, setConfirmPurge] = useState(false);

  useEffect(() => {
    getAlbumMediaCount(album.id).then(setCount).catch(() => setCount(0));
  }, [album.id]);

  const remaining = daysLeft(album.purge_after);

  const doRestore = async () => {
    setBusy("restore");
    try {
      await restoreAlbum(album.id);
      haptic(18);
      toast.success("Album restored");
      onRestored();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("none");
    }
  };

  const doPurge = async () => {
    setBusy("purge");
    try {
      await purgeAlbum(album.id);
      haptic([12, 60, 24]);
      toast.success("Album permanently deleted");
      onPurged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("none");
    }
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
          onClick={doRestore}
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
          onClick={() => {
            if (confirmPurge) void doPurge();
            else {
              setConfirmPurge(true);
              setTimeout(() => setConfirmPurge(false), 3500);
            }
          }}
          disabled={busy !== "none"}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-[11px] font-bold uppercase tracking-[0.16em] transition active:scale-[0.98] disabled:opacity-50 ${
            confirmPurge
              ? "border-rose-400/70 bg-rose-500/20 text-rose-100 shadow-[0_0_24px_-8px_rgba(244,114,182,0.7)]"
              : "border-rose-400/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          {busy === "purge" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Trash2 className="h-3.5 w-3.5" />
          )}
          {confirmPurge ? "Confirm purge" : "Delete forever"}
        </button>
      </div>
    </motion.div>
  );
}
