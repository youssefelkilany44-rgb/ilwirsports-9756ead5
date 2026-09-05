import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  MoreHorizontal,
  X,
  Pencil,
  Image as ImageIcon,
  Tag,
  ShieldCheck,
  Archive,
  EyeOff,
  Eye,
  Share2,
  Copy,
  Trash2,
  ArchiveRestore,
  RotateCcw,
  Lock,
  Globe2,
  Users,
  Calendar,
  Link as LinkIcon,
  Loader2,
} from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import {
  archiveAlbum,
  hideAlbum,
  setAlbumVisibility,
  softDeleteAlbum,
  restoreAlbum,
  updateAlbum,
  getAlbumMediaCount,
  type Album,
  type AlbumVisibility,
} from "@/lib/gallery";
import { shareUrl } from "@/lib/routes";

type Props = {
  album: Album;
  isOwner: boolean;
  onChanged: (next: Partial<Album>) => void;
  onDeleted?: () => void;
  /** Visual variant — overlay sits on top of cards/headers */
  variant?: "overlay" | "inline";
};

const VIS: Array<{ v: AlbumVisibility; label: string; sub: string; icon: React.ElementType }> = [
  { v: "public", label: "Public", sub: "Anyone on ILWIR can view", icon: Globe2 },
  { v: "followers_only", label: "Followers only", sub: "People who follow you", icon: Users },
  { v: "club_only", label: "Club members", sub: "Inside your club only", icon: Users },
  { v: "session_only", label: "Session players", sub: "Players in this session", icon: Calendar },
  { v: "invite_only", label: "Invite only", sub: "Only invited people", icon: Lock },
  { v: "link_access", label: "Anyone with link", sub: "Unlisted — link required", icon: LinkIcon },
  { v: "premium_only", label: "Premium members", sub: "ILWIR Premium only", icon: DiamondIcon },
  { v: "private", label: "Private vault", sub: "Only you can view", icon: Lock },
];

export function AlbumManageMenu({
  album,
  isOwner,
  onChanged,
  onDeleted,
  variant = "overlay",
}: Props) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<null | "main" | "visibility" | "rename" | "delete">(null);
  const isArchived = !!album.archived_at;
  const isHidden = !!album.hidden_at;
  const isDeleted = !!album.deleted_at;

  function openMenu(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    haptic(10);
    setOpen(true);
    setSheet("main");
  }

  const btn =
    variant === "overlay"
      ? "absolute right-2 top-2 z-20 grid h-8 w-8 place-items-center rounded-full border border-white/15 bg-black/55 text-pearl backdrop-blur-md transition-colors hover:bg-black/75"
      : "grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-card/70 text-pearl backdrop-blur-md hover:border-emerald-core/40";

  return (
    <>
      <button type="button" aria-label="Album options" onClick={openMenu} className={btn}>
        <MoreHorizontal className="h-4 w-4" />
      </button>

      <AnimatePresence>
        {open && sheet === "main" && (
          <SheetShell onClose={() => setOpen(false)} title={album.title} subtitle="Manage memory">
            <Section label="Album">
              <Row
                icon={Pencil}
                label="Rename album"
                onClick={() => setSheet("rename")}
                disabled={!isOwner}
              />
              <Row
                icon={ShieldCheck}
                label="Change privacy"
                value={visLabel(album.visibility)}
                onClick={() => setSheet("visibility")}
                disabled={!isOwner}
              />
            </Section>

            <Section label="Visibility">
              <Row
                icon={isArchived ? ArchiveRestore : Archive}
                label={isArchived ? "Unarchive" : "Archive album"}
                hint={
                  isArchived
                    ? "Restore to active gallery"
                    : "Hide from public profile, keep privately"
                }
                disabled={!isOwner}
                onClick={async () => {
                  try {
                    await archiveAlbum(album.id, !isArchived);
                    onChanged({ archived_at: isArchived ? null : new Date().toISOString() });
                    haptic(20);
                    toast.success(isArchived ? "Album unarchived" : "Album archived");
                    setOpen(false);
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              />
              <Row
                icon={isHidden ? Eye : EyeOff}
                label={isHidden ? "Unhide album" : "Hide album"}
                hint={
                  isHidden
                    ? "Show in feeds and search again"
                    : "Remove from feeds, search, and profile"
                }
                disabled={!isOwner}
                onClick={async () => {
                  try {
                    await hideAlbum(album.id, !isHidden);
                    onChanged({ hidden_at: isHidden ? null : new Date().toISOString() });
                    haptic(20);
                    toast.success(isHidden ? "Album visible again" : "Album hidden");
                    setOpen(false);
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              />
            </Section>

            <Section label="Share">
              <Row
                icon={Share2}
                label="Share album"
                onClick={async () => {
                  const url =
                    shareUrl.session?.(album.id) ?? `${location.origin}/gallery/${album.id}`;
                  try {
                    if (navigator.share) await navigator.share({ title: album.title, url });
                    else {
                      await navigator.clipboard.writeText(url);
                      toast.success("Link copied");
                    }
                    setOpen(false);
                  } catch {
                    /* user cancelled */
                  }
                }}
              />
              <Row
                icon={Copy}
                label="Copy share link"
                onClick={async () => {
                  const url = `${location.origin}/gallery/${album.id}`;
                  await navigator.clipboard.writeText(url);
                  toast.success("Link copied");
                  setOpen(false);
                }}
              />
            </Section>

            {isOwner && (
              <Section label="Danger zone">
                {isDeleted ? (
                  <Row
                    icon={RotateCcw}
                    label="Restore album"
                    tone="emerald"
                    onClick={async () => {
                      try {
                        await restoreAlbum(album.id);
                        onChanged({ deleted_at: null, purge_after: null });
                        toast.success("Album restored");
                        setOpen(false);
                      } catch (e) {
                        toast.error((e as Error).message);
                      }
                    }}
                  />
                ) : (
                  <Row
                    icon={Trash2}
                    label="Delete album"
                    tone="danger"
                    onClick={() => setSheet("delete")}
                  />
                )}
              </Section>
            )}
          </SheetShell>
        )}

        {open && sheet === "visibility" && (
          <VisibilitySheet
            album={album}
            onBack={() => setSheet("main")}
            onClose={() => setOpen(false)}
            onPicked={async (v) => {
              try {
                await setAlbumVisibility(album.id, v);
                onChanged({ visibility: v, is_public: v === "public" });
                toast.success(`Privacy set to ${visLabel(v)}`);
                setOpen(false);
              } catch (e) {
                toast.error((e as Error).message);
              }
            }}
          />
        )}

        {open && sheet === "rename" && (
          <RenameSheet
            album={album}
            onBack={() => setSheet("main")}
            onClose={() => setOpen(false)}
            onSaved={(patch) => {
              onChanged(patch);
              setOpen(false);
            }}
          />
        )}

        {open && sheet === "delete" && (
          <DeleteSheet
            album={album}
            onBack={() => setSheet("main")}
            onClose={() => setOpen(false)}
            onArchived={() => {
              onChanged({ archived_at: new Date().toISOString() });
              setOpen(false);
            }}
            onDeleted={() => {
              onChanged({ deleted_at: new Date().toISOString() });
              onDeleted?.();
              setOpen(false);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}

function visLabel(v: AlbumVisibility): string {
  return VIS.find((x) => x.v === v)?.label ?? v;
}

/* ----------------------- Shared sheet primitives ----------------------- */

function SheetShell({
  children,
  onClose,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  onClose: () => void;
  title: string;
  subtitle?: string;
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const subtitleId = useId();

  useEffect(() => {
    // Remember the element that opened the sheet so we can return focus
    // to it on close — keyboard users must never lose their place.
    const opener = document.activeElement as HTMLElement | null;

    // Lock background scroll.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Move focus into the dialog (first focusable, or the dialog itself).
    requestAnimationFrame(() => {
      const root = dialogRef.current;
      if (!root) return;
      const focusables = root.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])',
      );
      (focusables[0] ?? root).focus();
    });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      // Focus trap: cycle Tab within the dialog.
      const root = dialogRef.current;
      if (!root) return;
      const f: HTMLElement[] = Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el: HTMLElement) => !el.hasAttribute("aria-hidden"));
      if (f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      // Return focus to the trigger so screen readers / keyboard users
      // resume where they were.
      if (opener && typeof opener.focus === "function") opener.focus();
    };
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end justify-center bg-black/75 backdrop-blur-md sm:items-center"
      onClick={onClose}
    >
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 30, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 28 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-t-[28px] border border-border bg-card/95 shadow-[0_-30px_80px_-20px_rgba(16,185,129,0.35)] backdrop-blur-2xl focus:outline-none sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/5 px-5 py-4">
          <div className="min-w-0">
            <p id={titleId} className="truncate font-display text-base font-bold text-pearl">
              {title}
            </p>
            {subtitle && (
              <p
                id={subtitleId}
                className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow/80"
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-white/5 text-pearl hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-core"
            aria-label="Close album options"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[78vh] overflow-y-auto px-2 py-2 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">{children}</div>
      </motion.div>
    </motion.div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-1 py-1.5">
      <p className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
        {label}
      </p>
      <div className="overflow-hidden rounded-2xl border border-white/5 bg-white/[0.02]">
        {children}
      </div>
    </div>
  );
}

function Row({
  icon: Icon,
  label,
  value,
  hint,
  onClick,
  disabled,
  tone = "default",
}: {
  icon: React.ElementType;
  label: string;
  value?: string;
  hint?: string;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "default" | "danger" | "emerald";
}) {
  const toneCls =
    tone === "danger"
      ? "text-rose-300 hover:bg-rose-500/10"
      : tone === "emerald"
        ? "text-emerald-glow hover:bg-emerald-core/10"
        : "text-pearl hover:bg-white/[0.04]";
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex w-full items-center gap-3 px-3 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${toneCls}`}
    >
      <span
        className={`grid h-9 w-9 place-items-center rounded-xl border ${
          tone === "danger"
            ? "border-rose-400/30 bg-rose-500/10"
            : tone === "emerald"
              ? "border-emerald-core/30 bg-emerald-core/10"
              : "border-white/10 bg-white/[0.04]"
        }`}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-semibold leading-tight">{label}</span>
        {hint && <span className="block text-[11px] text-mist/80">{hint}</span>}
      </span>
      {value && (
        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          {value}
        </span>
      )}
    </button>
  );
}

/* ----------------------- Visibility picker ----------------------- */

function VisibilitySheet({
  album,
  onBack,
  onClose,
  onPicked,
}: {
  album: Album;
  onBack: () => void;
  onClose: () => void;
  onPicked: (v: AlbumVisibility) => void;
}) {
  const options = useMemo(() => {
    return VIS.filter((o) => {
      if (o.v === "club_only" && !album.club_id) return false;
      if (o.v === "session_only" && !album.session_id) return false;
      return true;
    });
  }, [album.club_id, album.session_id]);
  return (
    <SheetShell onClose={onClose} title="Change privacy" subtitle={album.title}>
      <div className="space-y-1.5 px-2 py-2">
        {options.map((o) => {
          const active = album.visibility === o.v;
          return (
            <button
              key={o.v}
              onClick={() => onPicked(o.v)}
              className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition-all ${
                active
                  ? "border-emerald-core/60 bg-emerald-core/10 shadow-[0_0_30px_-12px_rgba(16,185,129,0.6)]"
                  : "border-white/8 bg-white/[0.02] hover:border-white/15"
              }`}
            >
              <span className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-pearl">
                <o.icon className="h-4 w-4" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-pearl">{o.label}</span>
                <span className="block text-[11px] text-mist/80">{o.sub}</span>
              </span>
              {active && (
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                  Active
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="px-3 pb-3 pt-1">
        <button onClick={onBack} className="text-[12px] font-semibold text-mist hover:text-pearl">
          ← Back
        </button>
      </div>
    </SheetShell>
  );
}

/* ----------------------- Rename ----------------------- */

function RenameSheet({
  album,
  onBack,
  onClose,
  onSaved,
}: {
  album: Album;
  onBack: () => void;
  onClose: () => void;
  onSaved: (p: Partial<Album>) => void;
}) {
  const [title, setTitle] = useState(album.title);
  const [description, setDescription] = useState(album.description ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <SheetShell onClose={onClose} title="Edit album" subtitle={album.title}>
      <div className="space-y-3 px-4 py-3">
        <label className="block text-[11px] font-bold uppercase tracking-[0.18em] text-mist/80">
          Title
        </label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 font-display text-base text-pearl focus:border-emerald-core/60 focus:outline-none"
        />
        <label className="block pt-2 text-[11px] font-bold uppercase tracking-[0.18em] text-mist/80">
          Description
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          rows={4}
          className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-pearl focus:border-emerald-core/60 focus:outline-none"
        />
        <div className="flex items-center justify-between gap-3 pt-2">
          <button onClick={onBack} className="text-[12px] font-semibold text-mist hover:text-pearl">
            ← Back
          </button>
          <button
            disabled={busy || !title.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await updateAlbum(album.id, { title, description });
                onSaved({
                  title: title.trim().slice(0, 80),
                  description: description.trim().slice(0, 500) || null,
                });
                toast.success("Album updated");
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
            className="flex items-center gap-2 rounded-full bg-emerald-core px-5 py-2.5 text-sm font-bold text-onyx shadow-[0_0_30px_-8px_rgba(16,185,129,0.7)] disabled:opacity-50"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save changes
          </button>
        </div>
      </div>
    </SheetShell>
  );
}

/* ----------------------- Delete ----------------------- */

function DeleteSheet({
  album,
  onBack,
  onClose,
  onArchived,
  onDeleted,
}: {
  album: Album;
  onBack: () => void;
  onClose: () => void;
  onArchived: () => void;
  onDeleted: () => void;
}) {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<"none" | "archive" | "delete">("none");
  useEffect(() => {
    getAlbumMediaCount(album.id)
      .then(setCount)
      .catch(() => setCount(0));
  }, [album.id]);
  return (
    <SheetShell
      onClose={onClose}
      title="Delete album?"
      subtitle="This action is reversible for 30 days"
    >
      <div className="space-y-4 px-4 py-3">
        <div className="relative overflow-hidden rounded-3xl border border-rose-400/30 bg-gradient-to-b from-rose-500/10 via-transparent to-amber-300/5 p-5">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-12 right-0 h-32 w-32 rounded-full bg-rose-500/20 blur-3xl"
          />
          <div className="flex items-start gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-rose-400/40 bg-rose-500/15 text-rose-200">
              <Trash2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-display text-base font-bold text-pearl">{album.title}</p>
              <p className="mt-1 text-[12px] text-mist">
                {count === null
                  ? "Counting media…"
                  : `${count} ${count === 1 ? "item" : "items"} will be moved to Recently Deleted.`}
              </p>
              <p className="mt-2 text-[11px] text-amber-200/80">
                You can restore within 30 days. After that the album and all media are permanently
                erased.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-2">
          <button
            disabled={busy !== "none"}
            onClick={async () => {
              setBusy("archive");
              try {
                await archiveAlbum(album.id, true);
                toast.success("Album archived");
                onArchived();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy("none");
              }
            }}
            className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-core/40 bg-emerald-core/10 px-4 py-3 text-sm font-bold text-emerald-glow hover:bg-emerald-core/15"
          >
            {busy === "archive" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Archive className="h-4 w-4" />
            )}
            Archive instead
          </button>
          <button
            disabled={busy !== "none"}
            onClick={async () => {
              setBusy("delete");
              try {
                await softDeleteAlbum(album.id);
                toast.success("Album moved to Recently Deleted");
                onDeleted();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy("none");
              }
            }}
            className="flex items-center justify-center gap-2 rounded-2xl border border-rose-400/50 bg-rose-500/15 px-4 py-3 text-sm font-bold text-rose-200 hover:bg-rose-500/25"
          >
            {busy === "delete" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            Delete Forever (30-day recovery)
          </button>
        </div>
        <button
          onClick={onBack}
          className="block text-[12px] font-semibold text-mist hover:text-pearl"
        >
          ← Back
        </button>
      </div>
    </SheetShell>
  );
}
