import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Tag,
  Trash2,
  X,
  Send,
  Share2,
} from "lucide-react";
import {
  type GalleryItem,
  type Comment,
  listComments,
  addComment,
  toggleLike,
  getLikeState,
  deleteItem,
  updateItemTags,
  deleteComment,
} from "@/lib/gallery";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import { PremiumButton } from "@/components/ui/ilwir";
import { PinchZoom } from "@/components/gallery/PinchZoom";
import { focalPointToObjectPosition } from "@/lib/focal-point";

type Props = {
  items: GalleryItem[];
  index: number;
  onClose: () => void;
  onIndex: (i: number) => void;
  onDeleted?: (id: string) => void;
  onTagsUpdated?: (id: string, tags: string[]) => void;
};

/**
 * Fullscreen media lightbox. Uses the shared motion presets (`tap`,
 * `transitions.spring`) and PremiumButton accents to stay visually unified
 * with the rest of the modal/sheet system. Kept as a full-bleed viewer
 * (rather than the bottom-sheet PremiumSheet body) because gallery media
 * needs the entire viewport.
 */
export function GalleryLightbox({
  items,
  index,
  onClose,
  onIndex,
  onDeleted,
  onTagsUpdated,
}: Props) {
  const item = items[index];
  const meId = useUserId();
  const me = meId ?? null;
  const [likes, setLikes] = useState({ count: 0, liked: false });
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [showInfo, setShowInfo] = useState(true);
  const [tagInput, setTagInput] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    let alive = true;
    setComments([]);
    setLikes({ count: 0, liked: false });
    Promise.all([getLikeState(item.id), listComments(item.id)])
      .then(([l, c]) => {
        if (!alive) return;
        setLikes(l);
        setComments(c);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [item?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (e.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, items.length, onIndex, onClose]);

  if (!item) return null;
  const owner = me && me === item.uploader_id;

  const doLike = async () => {
    const prev = likes;
    setLikes((s) => ({ count: s.count + (s.liked ? -1 : 1), liked: !s.liked }));
    try {
      await toggleLike(item.id);
    } catch (e) {
      setLikes(prev);
      toast.error((e as Error).message);
    }
  };

  const doComment = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      const c = await addComment(item.id, body);
      setComments((s) => [...s, c]);
      setBody("");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const doDelete = async () => {
    if (!confirm("Delete this media?")) return;
    try {
      await deleteItem(item);
      onDeleted?.(item.id);
      if (items.length <= 1) onClose();
      else onIndex(Math.min(index, items.length - 2));
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const addTag = async () => {
    const t = tagInput.trim();
    if (!t) return;
    const next = Array.from(new Set([...(item.tags ?? []), t]));
    try {
      const saved = await updateItemTags(item.id, next);
      setTagInput("");
      onTagsUpdated?.(item.id, saved);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const removeTag = async (t: string) => {
    const next = (item.tags ?? []).filter((x) => x !== t);
    try {
      const saved = await updateItemTags(item.id, next);
      onTagsUpdated?.(item.id, saved);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const doShare = async () => {
    try {
      if (navigator.share)
        await navigator.share({ url: item.url, title: item.caption ?? "ILWIR Gallery" });
      else {
        await navigator.clipboard.writeText(item.url);
        toast.success("Link copied");
      }
    } catch {}
  };

  const iconBtn =
    "grid h-10 w-10 place-items-center rounded-full border border-border bg-card/60 text-pearl backdrop-blur hover:bg-card";

  return (
    <AnimatePresence>
      <motion.div
        key="lightbox"
        role="dialog"
        aria-modal
        initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
        animate={{ opacity: 1, backdropFilter: "blur(20px)" }}
        exit={{ opacity: 0, backdropFilter: "blur(0px)" }}
        transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
        className="fixed inset-0 z-[100] flex flex-col bg-onyx/95"
      >
        {/* Top bar */}
        <div
          className="flex items-center justify-between px-4 py-3"
          style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top))" }}
        >
          <motion.button
            whileTap={tap}
            transition={transitions.spring}
            onClick={onClose}
            className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card/70 text-pearl backdrop-blur-xl hover:bg-card shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </motion.button>
          <div className="text-[11px] uppercase tracking-[0.2em] text-mist">
            {index + 1} / {items.length}
          </div>
          <motion.button
            whileTap={tap}
            transition={transitions.spring}
            onClick={doShare}
            className={iconBtn}
            aria-label="Share"
          >
            <Share2 className="h-5 w-5" />
          </motion.button>
        </div>

        {/* Media */}
        <div className="relative flex-1 select-none">
          <motion.button
            whileTap={tap}
            transition={transitions.spring}
            onClick={() => index > 0 && onIndex(index - 1)}
            disabled={index === 0}
            className={cn(
              "absolute left-2 top-1/2 z-10 -translate-y-1/2",
              iconBtn,
              index === 0 && "opacity-30",
            )}
            aria-label="Previous"
          >
            <ChevronLeft className="h-6 w-6" />
          </motion.button>
          <motion.button
            whileTap={tap}
            transition={transitions.spring}
            onClick={() => index < items.length - 1 && onIndex(index + 1)}
            disabled={index === items.length - 1}
            className={cn(
              "absolute right-2 top-1/2 z-10 -translate-y-1/2",
              iconBtn,
              index === items.length - 1 && "opacity-30",
            )}
            aria-label="Next"
          >
            <ChevronRight className="h-6 w-6" />
          </motion.button>

          <motion.div
            key={item.id}
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.3}
            onDragEnd={(_, info) => {
              // Swipe down to close, swipe up no-op
              if (info.offset.y > 120 || info.velocity.y > 700) onClose();
            }}
            className="flex h-full items-center justify-center px-2 touch-pan-x"
          >
            <PinchZoom resetKey={item.id} className="px-1">
              {item.is_video ? (
                <video
                  src={item.url}
                  controls
                  playsInline
                  draggable={false}
                  className="max-h-full max-w-full select-none rounded-2xl shadow-depth-3"
                />
              ) : (
                <img
                  src={item.url}
                  alt={item.caption ?? ""}
                  draggable={false}
                  loading="eager"
                  style={{
                    objectPosition: focalPointToObjectPosition({
                      x: item.focal_x,
                      y: item.focal_y,
                    }),
                  }}
                  className="max-h-full max-w-full select-none rounded-2xl object-contain shadow-depth-3"
                />
              )}
            </PinchZoom>
          </motion.div>
        </div>

        {/* Action bar */}
        <div className="border-t border-border bg-onyx/90 px-4 py-3">
          <div className="flex items-center gap-3">
            <motion.button
              whileTap={tap}
              transition={transitions.spring}
              onClick={doLike}
              className="flex items-center gap-1.5 text-sm text-pearl"
              aria-label="Like"
            >
              <Heart className={cn("h-5 w-5", likes.liked && "fill-rose-500 text-rose-500")} />
              <span className="tabular-nums">{likes.count}</span>
            </motion.button>
            <motion.button
              whileTap={tap}
              transition={transitions.spring}
              onClick={() => setShowInfo((s) => !s)}
              className="flex items-center gap-1.5 text-sm text-pearl"
              aria-label="Comments"
            >
              <MessageCircle className="h-5 w-5" />
              <span className="tabular-nums">{comments.length}</span>
            </motion.button>
            <div className="flex-1" />
            {owner && (
              <motion.button
                whileTap={tap}
                transition={transitions.spring}
                onClick={doDelete}
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist hover:text-rose-400"
                aria-label="Delete"
              >
                <Trash2 className="h-4 w-4" />
              </motion.button>
            )}
          </div>
          {item.caption && <p className="mt-2 text-sm text-pearl/90">{item.caption}</p>}

          {showInfo && (
            <div className="mt-3 space-y-3">
              {/* Tags */}
              <div>
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-mist">
                  <Tag className="h-3.5 w-3.5" /> Tags
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {(item.tags ?? []).map((t) => (
                    <span
                      key={t}
                      className="group inline-flex items-center gap-1 rounded-full bg-emerald-core/15 px-2.5 py-1 text-[11px] font-medium text-emerald-glow"
                    >
                      #{t}
                      {owner && (
                        <button
                          onClick={() => removeTag(t)}
                          className="opacity-60 hover:opacity-100"
                          aria-label={`Remove tag ${t}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                  {owner && (
                    <input
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())}
                      placeholder="add tag"
                      className="h-7 w-24 rounded-full border border-border bg-card px-2.5 text-[11px] text-pearl placeholder:text-mist outline-none focus:ring-1 focus:ring-emerald-core"
                      maxLength={24}
                    />
                  )}
                </div>
              </div>

              {/* Comments */}
              <div className="max-h-48 space-y-2 overflow-y-auto">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-start gap-2 rounded-xl border border-border bg-card/60 px-3 py-2"
                  >
                    <div className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-emerald text-[11px] font-bold text-onyx">
                      {(c.author?.display_name ?? "?").slice(0, 1).toUpperCase()}
                    </div>
                    <div className="flex-1">
                      <div className="text-[11px] font-medium text-mist">
                        {c.author?.display_name ?? "Athlete"}
                      </div>
                      <p className="text-sm text-pearl/95">{c.body}</p>
                    </div>
                    {me === c.user_id && (
                      <button
                        onClick={() => {
                          deleteComment(c.id)
                            .then(() => setComments((s) => s.filter((x) => x.id !== c.id)))
                            .catch((e) => toast.error((e as Error).message));
                        }}
                        className="text-mist hover:text-rose-400"
                        aria-label="Delete comment"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                {!comments.length && (
                  <p className="text-center text-[12px] text-mist">Be the first to comment.</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <input
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), doComment())}
                  placeholder="Add a comment…"
                  maxLength={500}
                  className="flex-1 rounded-full border border-border bg-card px-4 py-2 text-sm text-pearl placeholder:text-mist outline-none focus:ring-1 focus:ring-emerald-core"
                />
                <PremiumButton
                  variant="primary"
                  size="sm"
                  onClick={doComment}
                  disabled={busy || !body.trim()}
                  loading={busy}
                  className="!h-9 !w-9 !p-0"
                  aria-label="Send"
                >
                  {!busy && <Send className="h-4 w-4" />}
                </PremiumButton>
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
