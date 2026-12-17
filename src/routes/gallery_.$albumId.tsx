import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  Upload,
  Search,
  Loader2,
  Image as ImageIcon,
  Play,
  Calendar,
  Users,
  Lock,
  Globe2,
  Camera,
  Video,
  Share2,
  Trash2,
  Copy,
  CheckCircle2,
  X,
  Download,
  Info,
  ImagePlus,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

import { validateMedia } from "@/lib/media-validation";
import { focalPointToObjectPosition } from "@/lib/focal-point";
import {
  getAlbum,
  listItems,
  refreshSignedItems,
  GALLERY_RESIGN_INTERVAL_MS,
  uploadItems,
  deleteItem,
  getAlbumLinkContext,
  setAlbumCoverFromFile,
  setAlbumCoverFromUrl,
  clearAlbumCover,
  updateItemCaption,
  reportItem,
  type Album,
  type GalleryItem,
  type AlbumLinkContext,
  type MediaReportReason,
} from "@/lib/gallery";
import { AlbumManageMenu } from "@/components/gallery/AlbumManageMenu";
import { GalleryLightbox } from "@/components/gallery/GalleryLightbox";
import { DynamicCover } from "@/components/gallery/DynamicCover";
import { SmartImage } from "@/components/SmartImage";
import { useLongPress } from "@/hooks/use-long-press";
import { haptic } from "@/lib/haptics";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import { track } from "@/lib/analytics";
import { motion, AnimatePresence } from "framer-motion";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/gallery_/$albumId")({
  head: () => ({ meta: [{ title: "Album — ILWIR Gallery" }] }),
  component: AlbumPage,
});

function AlbumPage() {
  const { albumId } = Route.useParams();
  const nav = useNavigate();
  const [album, setAlbum] = useState<Album | null>(null);
  const [links, setLinks] = useState<AlbumLinkContext | null>(null);
  const [items, setItems] = useState<GalleryItem[] | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [captureKind, setCaptureKind] = useState<"photo" | "video" | "mixed" | null>(null);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [pulse, setPulse] = useState(false);
  const [quickActions, setQuickActions] = useState<GalleryItem | null>(null);
  const [changeCoverOpen, setChangeCoverOpen] = useState(false);
  const [coverSavingBusy, setCoverSavingBusy] = useState(false);
  const [pendingCapture, setPendingCapture] = useState<{
    file: File;
    url: string;
    kind: "photo" | "video";
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoCaptureRef = useRef<HTMLInputElement>(null);
  const videoCaptureRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMe(getClientUserId());
    Promise.all([getAlbum(albumId), listItems(albumId)])
      .then(([a, i]) => {
        setAlbum(a);
        setItems(i);
        track("gallery_album_open", {
          album_id: a.id,
          album_type: a.album_type,
          is_public: a.is_public,
          has_session: Boolean(a.session_id),
          has_club: Boolean(a.club_id),
          item_count: i.length,
        });
        if (a.session_id || a.club_id) {
          getAlbumLinkContext(a)
            .then(setLinks)
            .catch(() => {});
        }
      })
      .catch((e) => toast.error((e as Error).message));
  }, [albumId]);

  // Signed links are short-lived: re-sign the shown items while the page stays open.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = itemsRef.current;
      if (!current?.length) return;
      refreshSignedItems(current)
        .then((next) => {
          const urls = new Map(next.map((x) => [x.id, x.url]));
          setItems((s) => s?.map((x) => (urls.has(x.id) ? { ...x, url: urls.get(x.id) as string } : x)) ?? s);
        })
        .catch(() => {});
    }, GALLERY_RESIGN_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, []);

  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    items?.forEach((i) => i.tags.forEach((t) => m.set(t, (m.get(t) ?? 0) + 1)));
    return Array.from(m.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24);
  }, [items]);

  const filtered = useMemo(() => {
    if (!items) return [];
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (activeTag && !i.tags.includes(activeTag)) return false;
      if (q) {
        const hay = `${i.caption ?? ""} ${i.tags.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, query, activeTag]);

  const onPick = () => fileRef.current?.click();

  const uploadFiles = async (
    rawFiles: File[],
    source: "picker" | "camera_photo" | "camera_video",
  ) => {
    if (!rawFiles.length) return;

    // Validate everything before uploading
    const ok: File[] = [];
    for (const f of rawFiles) {
      const res = await validateMedia(f);
      if (!res.ok) {
        toast.error(res.reason);
        track("gallery_media_rejected", {
          source,
          reason: res.code,
          message: res.reason,
          size: f.size,
          mime: f.type || "unknown",
          album_id: albumId,
        });
        continue;
      }
      ok.push(f);
      if (res.kind === "video" && res.meta?.thumbnailUrl) {
        URL.revokeObjectURL(res.meta.thumbnailUrl);
      }
    }
    if (!ok.length) return;

    setUploading(true);
    setProgress({ done: 0, total: ok.length });
    const hasVideo = ok.some((f) => f.type.startsWith("video/"));
    const hasPhoto = ok.some((f) => !f.type.startsWith("video/"));
    setCaptureKind(
      source === "camera_photo"
        ? "photo"
        : source === "camera_video"
          ? "video"
          : hasVideo && hasPhoto
            ? "mixed"
            : hasVideo
              ? "video"
              : "photo",
    );
    const t0 = performance.now();
    try {
      const hadCover = Boolean(album?.cover_url);
      const added = await uploadItems(albumId, ok, {
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setItems((s) => [...added, ...(s ?? [])]);
      toast.success(`Memory secured · ${added.length} item${added.length === 1 ? "" : "s"}`);
      haptic([12, 60, 24]);
      setPulse(true);
      window.setTimeout(() => setPulse(false), 1400);
      // If we had no cover, uploadItems just auto-set one. Refresh + invite to change.
      if (!hadCover) {
        getAlbum(albumId)
          .then((a) => {
            setAlbum(a);
            if (a.cover_url) {
              toast("We set this as your album cover", {
                description: "Tap Change Cover anytime to pick another.",
                icon: <DiamondIcon className="h-4 w-4" still />,
              });
            }
          })
          .catch(() => {});
      }
      ok.forEach((f) => {
        track("gallery_upload_outcome", {
          album_id: albumId,
          outcome: "success",
          source,
          kind: f.type.startsWith("video/") ? "video" : "photo",
          size: f.size,
          mime: f.type,
          total_ms: Math.round(performance.now() - t0),
        });
      });
    } catch (err) {
      const msg = (err as Error).message;
      toast.error(msg);
      track("gallery_upload_outcome", {
        album_id: albumId,
        outcome: "error",
        source,
        count: ok.length,
        message: msg,
        total_ms: Math.round(performance.now() - t0),
      });
    } finally {
      setUploading(false);
      setCaptureKind(null);
    }
  };

  const onFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 20);
    e.target.value = "";
    await uploadFiles(files, "picker");
  };

  const MAX_VIDEO_SECONDS = 15;

  const probeVideoDuration = (file: File): Promise<number> =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.src = url;
      const cleanup = () => URL.revokeObjectURL(url);
      v.onloadedmetadata = () => {
        const d = isFinite(v.duration) ? v.duration : 0;
        cleanup();
        resolve(d);
      };
      v.onerror = () => {
        cleanup();
        resolve(0);
      };
    });

  const onCameraCapture = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: "photo" | "video",
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    const f = files[0];
    if (kind === "video") {
      const dur = await probeVideoDuration(f);
      if (dur > MAX_VIDEO_SECONDS + 0.5) {
        toast.error(`Clip is ${Math.round(dur)}s — keep it under ${MAX_VIDEO_SECONDS}s`);
        track("gallery_camera_capture_rejected", {
          reason: "video_too_long",
          duration_s: Math.round(dur),
          album_id: albumId,
        });
        return;
      }
    }
    track("gallery_camera_capture", {
      source: "album_page",
      kind,
      size: f.size,
      mime: f.type,
      album_id: albumId,
    });
    if (pendingCapture) URL.revokeObjectURL(pendingCapture.url);
    setPendingCapture({ file: f, url: URL.createObjectURL(f), kind });
  };

  const confirmPendingCapture = async () => {
    if (!pendingCapture) return;
    const { file, kind, url } = pendingCapture;
    setPendingCapture(null);
    URL.revokeObjectURL(url);
    await uploadFiles([file], kind === "photo" ? "camera_photo" : "camera_video");
  };

  const retakePendingCapture = () => {
    if (!pendingCapture) return;
    const kind = pendingCapture.kind;
    URL.revokeObjectURL(pendingCapture.url);
    setPendingCapture(null);
    setTimeout(() => {
      if (kind === "photo") photoCaptureRef.current?.click();
      else videoCaptureRef.current?.click();
    }, 50);
  };

  const cancelPendingCapture = () => {
    if (!pendingCapture) return;
    URL.revokeObjectURL(pendingCapture.url);
    setPendingCapture(null);
  };

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 border-b border-border/50 bg-background/85 backdrop-blur-xl">
        <div className="flex items-center justify-between px-4 py-3">
          <BackButton fallbackTo="/gallery" />
          <h1 className="line-clamp-1 max-w-[55%] font-display text-base font-bold text-pearl">
            {album?.title ?? "Album"}
          </h1>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => photoCaptureRef.current?.click()}
              disabled={uploading}
              className="grid h-9 w-9 place-items-center rounded-full border border-emerald-core/40 bg-card/60 text-emerald-glow disabled:opacity-50 active:scale-95 transition"
              aria-label="Capture photo"
              title="Capture photo"
            >
              <Camera className="h-4 w-4" />
            </button>
            <button
              onClick={() => videoCaptureRef.current?.click()}
              disabled={uploading}
              className="relative grid h-9 w-9 place-items-center rounded-full border border-gold-core/40 bg-card/60 text-gold-core disabled:opacity-50 active:scale-95 transition"
              aria-label="Capture video (max 15 seconds)"
              title="Capture video — 15s max"
            >
              <Video className="h-4 w-4" />
              <span className="absolute -bottom-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full border border-onyx bg-gold-core px-1 text-[8px] font-bold leading-none text-onyx">
                15s
              </span>
            </button>
            <button
              onClick={onPick}
              disabled={uploading}
              className="grid h-9 w-9 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft disabled:opacity-50"
              aria-label="Upload"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
            </button>
            {album && me && album.created_by === me && (
              <AlbumManageMenu
                album={album}
                isOwner
                variant="inline"
                onChanged={(patch) => setAlbum((a) => (a ? { ...a, ...patch } : a))}
                onDeleted={() => nav({ to: "/gallery" })}
              />
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={onFiles}
            className="hidden"
          />
          <input
            ref={photoCaptureRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => onCameraCapture(e, "photo")}
            className="hidden"
          />
          <input
            ref={videoCaptureRef}
            type="file"
            accept="video/*"
            capture="environment"
            onChange={(e) => onCameraCapture(e, "video")}
            className="hidden"
          />
        </div>
        {/* Search + tags */}
        <div className="px-4 pb-3">
          <div className="flex items-center gap-2 rounded-full border border-border/50 bg-card px-3 py-2">
            <Search className="h-4 w-4 text-mist" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search captions or #tags"
              className="flex-1 bg-transparent text-sm text-pearl placeholder:text-mist outline-none"
            />
          </div>
          {allTags.length > 0 && (
            <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setActiveTag(null)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium ${activeTag === null ? "bg-gradient-emerald text-onyx" : "bg-card text-mist"}`}
              >
                All
              </button>
              {allTags.map(([t, n]) => (
                <button
                  key={t}
                  onClick={() => setActiveTag(activeTag === t ? null : t)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-medium ${activeTag === t ? "bg-gradient-emerald text-onyx" : "bg-emerald-core/15 text-emerald-glow"}`}
                >
                  #{t} <span className="opacity-60">{n}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {uploading &&
          (() => {
            const isVideo = captureKind === "video";
            const isPhoto = captureKind === "photo";
            const isMixed = captureKind === "mixed";
            const Icon = isVideo ? Video : isMixed ? Upload : Camera;
            const label = isVideo
              ? "Capturing video"
              : isPhoto
                ? "Capturing photo"
                : isMixed
                  ? "Uploading media"
                  : "Uploading";
            const tone = isVideo
              ? {
                  ring: "border-gold-core/40",
                  bg: "bg-gold-core/10",
                  text: "text-gold-core",
                  bar: "bg-gradient-to-r from-gold-core to-amber-300",
                }
              : {
                  ring: "border-emerald-core/40",
                  bg: "bg-emerald-core/10",
                  text: "text-emerald-glow",
                  bar: "bg-gradient-emerald",
                };
            const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
            return (
              <div
                className={`border-t ${tone.ring} ${tone.bg} px-4 py-2.5`}
                role="status"
                aria-live="polite"
              >
                <div
                  className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.18em] ${tone.text}`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5" />
                    {label} {progress.done}/{progress.total}
                  </span>
                  <span className="tabular-nums">{pct}%</span>
                </div>
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-black/30">
                  <div
                    className={`h-full ${tone.bar} transition-[width] duration-300 ease-out`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}
      </header>

      {/* Cinematic album cover hero */}
      {album && (
        <section className="relative px-4 pt-4">
          <div className="relative h-56 w-full overflow-hidden rounded-[26px] border border-emerald-core/30 shadow-[0_18px_50px_-22px_rgba(16,185,129,0.55)]">
            {album.cover_url ? (
              <SmartImage
                src={album.cover_url}
                alt={`${album.title} cover`}
                width={900}
                sizes="(max-width: 640px) 100vw, 600px"
                surface="album-hero"
                className="h-full w-full object-cover"
              />
            ) : (
              <DynamicCover
                seed={album.cover_seed ?? album.id}
                albumType={album.album_type}
                sport={album.sport}
                title={album.title}
              />
            )}
            {/* gold rim & gradients */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(180deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0.0) 35%, rgba(0,0,0,0.75) 100%)",
              }}
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-40"
              style={{
                background:
                  "linear-gradient(135deg, transparent 35%, rgba(250,204,21,0.18) 50%, transparent 65%)",
                mixBlendMode: "screen",
              }}
            />
            {/* eyebrow chip */}
            <div className="absolute left-3 top-3 flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-pearl backdrop-blur">
                <DiamondIcon className="h-2.5 w-2.5" still />
                Album cover
              </span>
            </div>
            {/* title overlay */}
            <div className="absolute inset-x-0 bottom-0 p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
                {album.album_type}
                {album.sport ? ` · ${album.sport}` : ""}
              </p>
              <h2 className="mt-1 line-clamp-2 font-display text-xl font-bold text-pearl drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)]">
                {album.title}
              </h2>
              <p className="mt-1 text-[11px] text-mist">
                {(items?.length ?? 0) === 0
                  ? "Cover ready — now add the memories"
                  : `${items?.length} memor${items?.length === 1 ? "y" : "ies"} inside`}
              </p>
            </div>
            {/* Change cover */}
            {me && album.created_by === me && (
              <button
                onClick={() => setChangeCoverOpen(true)}
                className="absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/50 bg-black/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-pearl backdrop-blur transition active:scale-95"
              >
                <ImagePlus className="h-3 w-3 text-emerald-glow" />
                Change cover
              </button>
            )}
          </div>
        </section>
      )}

      {album && (
        <div className="flex flex-wrap items-center gap-1.5 px-5 pt-4">
          <span className="inline-flex items-center gap-1 rounded-full border border-border/50 bg-card/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-mist">
            {album.is_public ? (
              <Globe2 className="h-3 w-3" />
            ) : (
              <Lock className="h-3 w-3 text-amber-300" />
            )}
            {album.is_public ? "Public" : "Private"}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-glow">
            {album.album_type}
          </span>
          {album.sport && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border/50 bg-card/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-mist">
              {album.sport}
            </span>
          )}
          {links?.session && (
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: links.session.id }}
              onClick={() =>
                track("gallery_linked_session_tap", {
                  album_id: album.id,
                  session_id: links.session?.id,
                })
              }
              className="inline-flex max-w-[60%] items-center gap-1 rounded-full border border-border/50 bg-card/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-pearl"
            >
              <Calendar className="h-3 w-3 text-emerald-glow" />
              <span className="line-clamp-1">{links.session.title}</span>
            </Link>
          )}
          {links?.club && (
            <Link
              to="/clubs/$clubId"
              params={{ clubId: links.club.id }}
              onClick={() =>
                track("gallery_linked_club_tap", { album_id: album.id, club_id: links.club!.id })
              }
              className="inline-flex max-w-[60%] items-center gap-1 rounded-full border border-border/50 bg-card/60 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-pearl"
            >
              <Users className="h-3 w-3 text-emerald-glow" />
              <span className="line-clamp-1">{links.club.name}</span>
            </Link>
          )}
        </div>
      )}

      {album?.description && <p className="px-5 pt-3 text-sm text-mist">{album.description}</p>}

      <div className="px-3 pt-5">
        {/* Section heading separates cover from actual memories */}
        {items && items.length > 0 && (
          <div className="mb-3 flex items-end justify-between px-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                Memories inside
              </p>
              <p className="text-[11px] text-mist">
                {filtered.length === items.length
                  ? `${items.length} item${items.length === 1 ? "" : "s"}`
                  : `${filtered.length} of ${items.length}`}
              </p>
            </div>
          </div>
        )}

        {items === null && (
          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="aspect-square animate-pulse rounded-md bg-card" />
            ))}
          </div>
        )}

        {items && filtered.length === 0 && (
          <div className="mx-2 mt-6 overflow-hidden rounded-3xl border border-emerald-core/30 bg-gradient-to-b from-emerald-deep/30 via-card/60 to-card/40 p-7 text-center shadow-[0_18px_40px_-22px_rgba(16,185,129,0.45)]">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl border border-emerald-core/40 bg-emerald-core/15">
              <ImageIcon className="h-7 w-7 text-emerald-glow" />
            </div>
            {items.length === 0 ? (
              <>
                <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
                  Your album is ready
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-pearl">
                  Now add photos & videos inside
                </h2>
                <p className="mx-auto mt-2 max-w-xs text-[12px] leading-relaxed text-mist">
                  The cover sets the energy. The memories inside tell the story — capture the
                  brotherhood, the grind, the victories.
                </p>
                <button
                  onClick={onPick}
                  className="mt-4 inline-flex items-center gap-2 rounded-full bg-gradient-emerald px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.18em] text-onyx shadow-emerald-soft active:scale-[0.98]"
                >
                  <Upload className="h-4 w-4" /> Add first memory
                </button>
                <div className="mt-3 flex items-center justify-center gap-2 text-[10px] uppercase tracking-[0.18em] text-mist">
                  <button
                    onClick={() => photoCaptureRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-card/60 px-2.5 py-1 text-mist"
                  >
                    <Camera className="h-3 w-3 text-emerald-glow" /> Photo
                  </button>
                  <button
                    onClick={() => videoCaptureRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-card/60 px-2.5 py-1 text-mist"
                  >
                    <Video className="h-3 w-3 text-gold-core" /> Video
                  </button>
                </div>
              </>
            ) : (
              <>
                <h2 className="mt-3 font-display text-lg font-bold text-pearl">No matches</h2>
                <p className="mx-auto mt-1 max-w-xs text-sm text-mist">
                  Try a different search or tag.
                </p>
              </>
            )}
          </div>
        )}

        {items && filtered.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {filtered.map((it, i) => (
              <GridItem
                key={it.id}
                item={it}
                onOpen={() => setLightbox(i)}
                onLongPress={() => {
                  haptic(16);
                  setQuickActions(it);
                  track("gallery_quick_actions_open", {
                    item_id: it.id,
                    kind: it.is_video ? "video" : "photo",
                  });
                }}
              />
            ))}
          </div>
        )}
      </div>

      {lightbox !== null && (
        <GalleryLightbox
          items={filtered}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
          onDeleted={(id) => setItems((s) => s?.filter((x) => x.id !== id) ?? null)}
          onTagsUpdated={(id, tags) =>
            setItems((s) => s?.map((x) => (x.id === id ? { ...x, tags } : x)) ?? null)
          }
        />
      )}

      <QuickActionsSheet
        item={quickActions}
        canDelete={!!me && !!quickActions && me === quickActions.uploader_id}
        canEdit={
          !!me &&
          !!quickActions &&
          (me === quickActions.uploader_id || (!!album && me === album.created_by))
        }
        canSetCover={
          !!me && !!album && me === album.created_by && !!quickActions && !quickActions.is_video
        }
        canReport={!!me && !!quickActions && me !== quickActions.uploader_id}
        onSetCover={async () => {
          if (!quickActions) return;
          try {
            await setAlbumCoverFromUrl(albumId, quickActions.url);
            setAlbum((a) => (a ? { ...a, cover_url: quickActions.url } : a));
            haptic(18);
            toast.success("Cover updated");
            track("gallery_album_cover_change", { album_id: albumId, source: "quick_actions" });
            setQuickActions(null);
          } catch (e) {
            toast.error((e as Error).message);
          }
        }}
        onCaptionUpdated={(id, caption) => {
          setItems((s) => s?.map((x) => (x.id === id ? { ...x, caption } : x)) ?? null);
          setQuickActions((q) => (q && q.id === id ? { ...q, caption } : q));
        }}
        onClose={() => setQuickActions(null)}
        onDeleted={(id) => {
          setItems((s) => s?.filter((x) => x.id !== id) ?? null);
          setQuickActions(null);
        }}
      />

      {/* Change cover sheet */}
      <ChangeCoverSheet
        open={changeCoverOpen}
        busy={coverSavingBusy}
        hasCover={!!album?.cover_url}
        onClose={() => setChangeCoverOpen(false)}
        onUpload={async (file) => {
          setCoverSavingBusy(true);
          try {
            const url = await setAlbumCoverFromFile(albumId, file);
            setAlbum((a) => (a ? { ...a, cover_url: url } : a));
            haptic(18);
            toast.success("Cover updated");
            track("gallery_album_cover_change", { album_id: albumId, source: "upload" });
            setChangeCoverOpen(false);
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setCoverSavingBusy(false);
          }
        }}
        onRegenerate={async () => {
          setCoverSavingBusy(true);
          try {
            await clearAlbumCover(albumId);
            const a = await getAlbum(albumId);
            setAlbum(a);
            haptic(14);
            toast.success("Cover regenerated");
            track("gallery_album_cover_change", { album_id: albumId, source: "regenerate" });
            setChangeCoverOpen(false);
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setCoverSavingBusy(false);
          }
        }}
      />

      {/* Success pulse — emerald flash after upload completes */}
      <AnimatePresence>
        {pulse && (
          <motion.div
            key="pulse"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.15 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none fixed inset-x-0 top-24 z-[110] grid place-items-center"
            aria-live="polite"
            role="status"
          >
            <div className="flex items-center gap-2 rounded-full border border-emerald-core/50 bg-emerald-deep/70 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-pearl shadow-[0_18px_50px_-12px_rgba(16,185,129,0.6)] backdrop-blur-xl">
              <CheckCircle2 className="h-4 w-4 text-emerald-glow" />
              Memory secured
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Camera capture preview — confirm/retake before upload */}
      <AnimatePresence>
        {pendingCapture && (
          <motion.div
            key="capture-preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-2xl"
            role="dialog"
            aria-modal="true"
            aria-label="Review capture"
          >
            <div className="absolute inset-0 flex flex-col">
              <div
                className="flex items-center justify-between px-4"
                style={{ paddingTop: "calc(env(safe-area-inset-top) + 1rem)" }}
              >
                <button
                  onClick={cancelPendingCapture}
                  className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-white/5 text-pearl backdrop-blur active:scale-95 transition"
                  aria-label="Discard"
                >
                  <X className="h-5 w-5" />
                </button>
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                  Review {pendingCapture.kind}
                </span>
                <div className="h-10 w-10" />
              </div>

              <div className="flex-1 grid place-items-center px-4 py-4 min-h-0">
                <motion.div
                  initial={{ scale: 0.94, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 24 }}
                  className="relative max-h-full max-w-full overflow-hidden rounded-[24px] border border-emerald-core/30 shadow-[0_30px_80px_-20px_rgba(16,185,129,0.55)]"
                >
                  {pendingCapture.kind === "video" ? (
                    <video
                      src={pendingCapture.url}
                      controls
                      playsInline
                      className="max-h-[60vh] max-w-full object-contain bg-black"
                    />
                  ) : (
                    <img
                      src={pendingCapture.url}
                      alt="Captured preview"
                      className="max-h-[60vh] max-w-full object-contain bg-black"
                    />
                  )}
                </motion.div>
              </div>

              <div
                className="px-4 pt-2"
                style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.5rem)" }}
              >
                <div className="flex gap-3">
                  <button
                    onClick={retakePendingCapture}
                    disabled={uploading}
                    className="flex-1 flex items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-3.5 text-sm font-bold uppercase tracking-[0.16em] text-pearl backdrop-blur active:scale-[0.98] transition disabled:opacity-50"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Retake
                  </button>
                  <button
                    onClick={confirmPendingCapture}
                    disabled={uploading}
                    className="flex-[1.4] flex items-center justify-center gap-2 rounded-full bg-gradient-emerald px-4 py-3.5 text-sm font-bold uppercase tracking-[0.16em] text-onyx shadow-emerald-soft active:scale-[0.98] transition disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Upload
                  </button>
                </div>
                <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-mist">
                  Tap retake to shoot again
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* fallback to silence unused-var warning */}
      <span hidden>{me ?? ""}</span>
    </div>
  );
}

function GridItem({
  item,
  onOpen,
  onLongPress,
}: {
  item: GalleryItem;
  onOpen: () => void;
  onLongPress: () => void;
}) {
  const handlers = useLongPress({ onLongPress, onClick: onOpen });
  return (
    <button
      {...handlers}
      className="group relative aspect-square overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-white/5 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.7)] transition active:scale-[0.98] transform-gpu touch-manipulation"
      aria-label={item.is_video ? "Open video" : "Open photo"}
    >
      {item.is_video ? (
        <>
          <video
            src={item.url}
            className="h-full w-full object-cover"
            style={{
              objectPosition: focalPointToObjectPosition({ x: item.focal_x, y: item.focal_y }),
            }}
            muted
            playsInline
            preload="metadata"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25"
          />
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="grid h-10 w-10 place-items-center rounded-full bg-white/90 text-onyx shadow-[0_6px_20px_-6px_rgba(0,0,0,0.5)] transition group-hover:scale-105">
              <Play className="h-4 w-4 translate-x-[1px]" />
            </div>
          </div>
          <span className="pointer-events-none absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/60 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-pearl backdrop-blur">
            <Video className="h-2.5 w-2.5 text-gold-core" />
            Video
          </span>
        </>
      ) : (
        <>
          <SmartImage
            src={item.url}
            alt={item.caption ?? ""}
            width={320}
            sizes="(max-width: 640px) 33vw, 240px"
            surface="gallery-grid"
            style={{
              objectPosition: focalPointToObjectPosition({ x: item.focal_x, y: item.focal_y }),
            }}
            className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.06]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
            style={{ background: "linear-gradient(to top, rgba(0,0,0,0.55) 0%, transparent 60%)" }}
          />
        </>
      )}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-emerald-core/0 transition-[--tw-ring-color] duration-300 group-hover:ring-emerald-core/40"
      />
    </button>
  );
}

function QuickActionsSheet({
  item,
  canDelete,
  canSetCover,
  canEdit,
  canReport,
  onSetCover,
  onCaptionUpdated,
  onClose,
  onDeleted,
}: {
  item: GalleryItem | null;
  canDelete: boolean;
  canSetCover?: boolean;
  canEdit?: boolean;
  canReport?: boolean;
  onSetCover?: () => void | Promise<void>;
  onCaptionUpdated?: (id: string, caption: string | null) => void;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [draftCaption, setDraftCaption] = useState("");
  const [reportReason, setReportReason] = useState<MediaReportReason>("inappropriate");
  const [reportDetails, setReportDetails] = useState("");

  // Reset panels when item changes/closes
  useEffect(() => {
    if (!item) {
      setShowDetails(false);
      setEditing(false);
      setReporting(false);
      setReportDetails("");
    } else {
      setDraftCaption(item.caption ?? "");
    }
  }, [item]);

  const doShare = async () => {
    if (!item) return;
    try {
      if (navigator.share) {
        await navigator.share({ url: item.url, title: item.caption ?? "ILWIR Memory" });
      } else {
        await navigator.clipboard.writeText(item.url);
        toast.success("Link copied");
      }
      track("gallery_quick_action", { action: "share", item_id: item.id });
    } catch {
      /* user cancelled */
    }
  };

  const doCopy = async () => {
    if (!item) return;
    try {
      await navigator.clipboard.writeText(item.url);
      toast.success("Link copied");
      track("gallery_quick_action", { action: "copy_link", item_id: item.id });
    } catch (e) {
      toast.error((e as Error).message || "Could not copy link");
    }
  };

  const doDownload = async () => {
    if (!item) return;
    try {
      const res = await fetch(item.url, { mode: "cors" });
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const ext = (item.url.split(".").pop() ?? (item.is_video ? "mp4" : "jpg")).split("?")[0];
      const ts = new Date(item.created_at).toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `ilwir-memory-${ts}-${item.id.slice(0, 6)}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast.success("Saved to device");
      track("gallery_quick_action", { action: "download", item_id: item.id });
    } catch {
      // C2-04: the blob save can be refused (CORS, some iOS builds). Open the file
      // in a new tab so the customer can press and hold it to save, and say so.
      // Raw network text is never shown. A new-tab open cannot be detected
      // (noopener), so the message says what to do if nothing opened.
      window.open(item.url, "_blank", "noopener,noreferrer");
      toast.message("Opened the photo in a new tab. Press and hold it to save. If nothing opened, allow pop-ups and try again.");
    }
  };

  const doDelete = async () => {
    if (!item) return;
    if (!confirm("Delete this memory?")) return;
    setBusy(true);
    try {
      await deleteItem(item);
      track("gallery_quick_action", { action: "delete", item_id: item.id });
      onDeleted(item.id);
      toast.success("Memory removed");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const doSaveCaption = async () => {
    if (!item) return;
    setBusy(true);
    try {
      const next = await updateItemCaption(item.id, draftCaption);
      onCaptionUpdated?.(item.id, next);
      track("gallery_quick_action", { action: "edit_caption", item_id: item.id });
      toast.success("Caption saved");
      setEditing(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const doSubmitReport = async () => {
    if (!item) return;
    setBusy(true);
    try {
      await reportItem(item.id, reportReason, reportDetails);
      track("gallery_quick_action", {
        action: "report",
        item_id: item.id,
        reason: reportReason,
      });
      toast.success("Report submitted — our team will review it", {
        action: {
          label: "View",
          onClick: () => {
            window.location.href = "/my-reports";
          },
        },
      });
      setReporting(false);
      setReportDetails("");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          key="qa-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] bg-onyx/70 backdrop-blur-md"
        >
          <motion.div
            key="qa-sheet"
            initial={{ y: 32, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 32, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-3 bottom-3 max-h-[85vh] overflow-y-auto rounded-3xl border border-emerald-core/30 bg-card/95 p-3 shadow-[0_28px_60px_-20px_rgba(16,185,129,0.45)] backdrop-blur-xl"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                {editing ? "Edit caption" : reporting ? "Report media" : "Quick actions"}
              </span>
              <button
                onClick={onClose}
                className="grid h-7 w-7 place-items-center rounded-full bg-card/80 text-mist"
                aria-label="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Caption editor */}
            {editing && (
              <div className="space-y-3 px-1 py-2">
                <textarea
                  value={draftCaption}
                  onChange={(e) => setDraftCaption(e.target.value)}
                  maxLength={500}
                  rows={4}
                  placeholder="Add a caption for this memory…"
                  className="w-full rounded-2xl border border-emerald-core/30 bg-onyx/60 px-4 py-3 text-sm text-pearl focus:border-emerald-core/70 focus:outline-none"
                />
                <p className="text-right text-[10px] uppercase tracking-[0.16em] text-mist">
                  {draftCaption.length}/500
                </p>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    onClick={() => setEditing(false)}
                    className="text-[12px] font-semibold text-mist hover:text-pearl"
                  >
                    ← Back
                  </button>
                  <button
                    disabled={busy}
                    onClick={doSaveCaption}
                    className="flex items-center gap-2 rounded-full bg-gradient-emerald px-5 py-2.5 text-sm font-bold uppercase tracking-[0.14em] text-onyx shadow-emerald-soft disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save caption
                  </button>
                </div>
              </div>
            )}

            {/* Report flow */}
            {reporting && (
              <div className="space-y-3 px-1 py-2">
                <p className="text-[11px] leading-snug text-mist">
                  Help keep ILWIR a respectful, premium space. Reports are reviewed by moderators.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { v: "inappropriate", label: "Inappropriate" },
                      { v: "harassment", label: "Harassment" },
                      { v: "copyright", label: "Copyright" },
                      { v: "fake", label: "Fake / misleading" },
                      { v: "spam", label: "Spam" },
                      { v: "other", label: "Other" },
                    ] as Array<{ v: MediaReportReason; label: string }>
                  ).map((r) => {
                    const active = reportReason === r.v;
                    return (
                      <button
                        key={r.v}
                        onClick={() => setReportReason(r.v)}
                        className={`rounded-2xl border px-3 py-2.5 text-left text-[12px] font-semibold transition ${
                          active
                            ? "border-rose-400/70 bg-rose-500/15 text-rose-100"
                            : "border-border/50 bg-card/60 text-mist hover:border-border"
                        }`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>
                <textarea
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder="Add context (optional)"
                  className="w-full rounded-2xl border border-rose-400/30 bg-onyx/60 px-4 py-3 text-sm text-pearl focus:border-rose-400/70 focus:outline-none"
                />
                <div className="flex items-center justify-between gap-3 pt-1">
                  <button
                    onClick={() => setReporting(false)}
                    className="text-[12px] font-semibold text-mist hover:text-pearl"
                  >
                    ← Back
                  </button>
                  <button
                    disabled={busy}
                    onClick={doSubmitReport}
                    className="flex items-center gap-2 rounded-full bg-rose-500/90 px-5 py-2.5 text-sm font-bold uppercase tracking-[0.14em] text-pearl shadow-[0_0_30px_-8px_rgba(244,114,182,0.7)] disabled:opacity-50"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Submit report
                  </button>
                </div>
              </div>
            )}

            {/* Main actions */}
            {!editing && !reporting && (
              <>
                <div className="flex flex-col gap-1.5">
                  {canSetCover && onSetCover && (
                    <ActionRow
                      icon={ImagePlus}
                      label="Set as album cover"
                      onClick={() => void onSetCover()}
                    />
                  )}
                  {canEdit && (
                    <ActionRow
                      icon={DiamondIcon}
                      label={item.caption ? "Edit caption" : "Add caption"}
                      onClick={() => setEditing(true)}
                    />
                  )}
                  <ActionRow icon={Share2} label="Share" onClick={doShare} />
                  <ActionRow icon={Download} label="Download" onClick={doDownload} />
                  <ActionRow icon={Copy} label="Copy link" onClick={doCopy} />
                  <ActionRow
                    icon={Info}
                    label={showDetails ? "Hide details" : "Details"}
                    onClick={() => {
                      setShowDetails((s) => !s);
                      track("gallery_quick_action", { action: "details", item_id: item.id });
                    }}
                  />
                  {canReport && (
                    <ActionRow
                      icon={AlertTriangle}
                      label="Report media"
                      onClick={() => setReporting(true)}
                    />
                  )}
                  {canDelete && (
                    <ActionRow
                      icon={Trash2}
                      label={busy ? "Deleting…" : "Delete"}
                      onClick={doDelete}
                      destructive
                      disabled={busy}
                    />
                  )}
                </div>
                <AnimatePresence>
                  {showDetails && (
                    <motion.div
                      key="qa-details"
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="mt-3 overflow-hidden rounded-2xl border border-border/60 bg-onyx/60 p-3 text-[12px] text-mist"
                    >
                      <DetailRow k="Type" v={item.is_video ? "Video" : "Photo"} />
                      {item.width && item.height && (
                        <DetailRow k="Dimensions" v={`${item.width} × ${item.height}`} />
                      )}
                      <DetailRow k="Added" v={new Date(item.created_at).toLocaleString()} />
                      {item.tags.length > 0 && (
                        <DetailRow k="Tags" v={item.tags.map((t) => `#${t}`).join(" ")} />
                      )}
                      {item.caption && <DetailRow k="Caption" v={item.caption} />}
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function DetailRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/30 py-1.5 last:border-b-0">
      <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-mist/80">{k}</span>
      <span className="text-right text-[12px] text-pearl">{v}</span>
    </div>
  );
}

function ActionRow({
  icon: Icon,
  label,
  onClick,
  destructive,
  disabled,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition active:scale-[0.99] disabled:opacity-50 ${
        destructive
          ? "border-rose-500/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/15"
          : "border-border/60 bg-card/60 text-pearl hover:bg-card"
      }`}
    >
      <Icon className={`h-4 w-4 ${destructive ? "text-rose-300" : "text-emerald-glow"}`} />
      {label}
    </button>
  );
}

function ChangeCoverSheet({
  open,
  busy,
  hasCover,
  onClose,
  onUpload,
  onRegenerate,
}: {
  open: boolean;
  busy: boolean;
  hasCover: boolean;
  onClose: () => void;
  onUpload: (file: File) => void | Promise<void>;
  onRegenerate: () => void | Promise<void>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cc-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          className="fixed inset-0 z-[120] bg-onyx/75 backdrop-blur-md"
        >
          <motion.div
            key="cc-sheet"
            initial={{ y: 32, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 32, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-3 bottom-3 rounded-3xl border border-emerald-core/30 bg-card/95 p-4 shadow-[0_28px_60px_-20px_rgba(16,185,129,0.45)] backdrop-blur-xl"
            style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                  Album cover
                </p>
                <h3 className="font-display text-base font-bold text-pearl">
                  Choose the face of this memory
                </h3>
                <p className="mt-0.5 text-[11px] text-mist">
                  Your cover sets the energy. Make this album unforgettable.
                </p>
              </div>
              <button
                onClick={onClose}
                className="grid h-8 w-8 place-items-center rounded-full bg-card/80 text-mist"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <button
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="flex items-center gap-3 rounded-2xl border border-emerald-core/40 bg-emerald-core/10 px-4 py-3 text-left text-sm font-semibold text-pearl transition active:scale-[0.99] disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4 text-emerald-glow" />
                Upload new cover
              </button>
              <p className="-mt-1 ml-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                Or long-press any memory in the grid → "Set as album cover"
              </p>
              <button
                onClick={() => void onRegenerate()}
                disabled={busy}
                className="flex items-center gap-3 rounded-2xl border border-gold-core/30 bg-gold-core/5 px-4 py-3 text-left text-sm font-semibold text-pearl transition active:scale-[0.99] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 text-gold-core ${busy ? "animate-spin" : ""}`} />
                {hasCover ? "Use auto-generated cover" : "Regenerate auto cover"}
              </button>
            </div>

            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void onUpload(f);
              }}
              className="hidden"
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
