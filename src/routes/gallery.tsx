import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  ChevronLeft,
  Lock,
  Globe2,
  Sparkles,
  Trophy,
  Users,
  HeartHandshake,
  Award,
  Moon,
  Calendar,
  Search,
  X,
  Camera,
  Check,
  AlertCircle,
  Film,
  RotateCw,

} from "lucide-react";
import {
  listAlbums,
  createAlbum,
  uploadItems,
  listMyRecentSessions,
  listMyClubs,
  getSessionMemorySuggestion,
  type Album,
  type AlbumType,
  type AlbumVisibility,
  type LinkOption,
  type MemorySuggestion,
} from "@/lib/gallery";
import { SmartImage } from "@/components/SmartImage";
import { DynamicCover } from "@/components/gallery/DynamicCover";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { haptic } from "@/lib/haptics";
import { validateMedia, formatDuration, type MediaMeta } from "@/lib/media-validation";


import { toast } from "sonner";
import { track } from "@/lib/analytics";

export const Route = createFileRoute("/gallery")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { sessionId?: string } => ({
    sessionId: typeof s.sessionId === "string" ? s.sessionId : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Memories & Moments — ILWIR" },
      {
        name: "description",
        content:
          "Your athlete journey, brotherhood moments, session highlights and deen lifestyle — all in one premium memory ecosystem.",
      },
    ],
  }),
  component: GalleryIndex,
});


type Category = {
  key: AlbumType | "all";
  label: string;
  icon: React.ElementType;
  copy: string;
};

const CATEGORIES: Category[] = [
  { key: "all", label: "All", icon: Sparkles, copy: "All your memories" },
  { key: "session", label: "Session", icon: Calendar, copy: "Match-day moments" },
  { key: "tournament", label: "Tournament", icon: Trophy, copy: "Cup-day highlights" },
  { key: "club", label: "Club", icon: Users, copy: "Squad memories" },
  { key: "brotherhood", label: "Brotherhood", icon: HeartHandshake, copy: "Off-pitch bonds" },
  { key: "achievement", label: "Achievement", icon: Award, copy: "MVP & milestones" },
  { key: "deen", label: "Deen", icon: Moon, copy: "Faith & lifestyle" },
];

function GalleryIndex() {
  const nav = useNavigate();
  const { sessionId: incomingSessionId } = Route.useSearch();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<Category["key"]>("all");
  const [q, setQ] = useState("");
  const [suggestion, setSuggestion] = useState<MemorySuggestion | null>(null);

  useEffect(() => {
    listAlbums()
      .then(setAlbums)
      .catch((e) => {
        toast.error((e as Error).message);
        setAlbums([]);
      });
  }, []);

  // Contextual memory suggestion after a session ends.
  useEffect(() => {
    if (!incomingSessionId) return;
    let cancelled = false;
    getSessionMemorySuggestion(incomingSessionId)
      .then((s) => {
        if (cancelled || !s.session) return;
        setSuggestion(s);
        setOpen(true);
        track("gallery_session_suggestion_shown", {
          session_id: s.session.id,
          atmosphere: s.atmosphere,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [incomingSessionId]);


  const counts = useMemo(() => {
    const m: Record<string, number> = { all: albums?.length ?? 0 };
    albums?.forEach((a) => {
      m[a.album_type] = (m[a.album_type] ?? 0) + 1;
    });
    return m;
  }, [albums]);

  const filtered = useMemo(() => {
    if (!albums) return [];
    const needle = q.trim().toLowerCase();
    return albums.filter((a) => {
      if (cat !== "all" && a.album_type !== cat) return false;
      if (needle) {
        const hay = `${a.title} ${a.description ?? ""} ${a.sport ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [albums, cat, q]);

  return (
    <div
      className="min-h-screen bg-onyx text-pearl"
      style={{
        paddingBottom: "calc(var(--bottom-nav-h, 4.5rem) + env(safe-area-inset-bottom) + 1.5rem)",
      }}
    >
      {/* Hero */}
      <header
        className="relative overflow-hidden border-b border-border/40"
        style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.5rem)" }}
      >
        <div
          aria-hidden
          className="absolute -top-24 right-[-20%] h-72 w-72 rounded-full bg-emerald-core/25 blur-3xl"
        />
        <div
          aria-hidden
          className="absolute -bottom-24 left-[-10%] h-60 w-60 rounded-full bg-amber-400/15 blur-3xl"
        />
        <div className="relative flex items-center justify-between px-4 py-3">
          <Link
            to="/_tabs/profile"
            className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-card/70 text-pearl backdrop-blur"
            aria-label="Back to profile"
          >
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <h1 className="font-display text-[11px] font-bold uppercase tracking-[0.28em] text-mist">
            Memories & Moments
          </h1>
          <button
            onClick={() => setOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft transition active:scale-95"
            aria-label="New memory album"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="relative px-5 pb-5 pt-2">
          <motion.h2
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="font-display text-[26px] leading-tight font-bold text-pearl"
          >
            Your journey,{" "}
            <span className="bg-gradient-to-r from-emerald-glow to-amber-300 bg-clip-text text-transparent">
              one moment at a time.
            </span>
          </motion.h2>
          <p className="mt-1.5 max-w-[34ch] text-[13px] leading-snug text-mist">
            Capture session memories, brotherhood, MVP nights, and deen lifestyle — build the
            timeline of who you're becoming.
          </p>

          {/* Search */}
          <div className="mt-4 flex items-center gap-2 rounded-full border border-border/60 bg-card/60 px-3.5 py-2 backdrop-blur">
            <Search className="h-3.5 w-3.5 text-mist" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search memories, sports, moments…"
              className="flex-1 bg-transparent text-[13px] text-pearl outline-none placeholder:text-mist/70"
            />
            {q && (
              <button onClick={() => setQ("")} aria-label="Clear">
                <X className="h-3.5 w-3.5 text-mist" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Category rail */}
      <nav
        className="no-scrollbar relative flex gap-2 overflow-x-auto px-4 py-3"
        aria-label="Memory categories"
      >
        {CATEGORIES.map((c) => {
          const Icon = c.icon;
          const active = cat === c.key;
          const n = counts[c.key] ?? 0;
          return (
            <button
              key={c.key}
              onClick={() => {
                if (cat !== c.key) {
                  track("gallery_category_swipe", { from: cat, to: c.key, count: n });
                }
                setCat(c.key);
              }}
              className={`group flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${
                active
                  ? "border-emerald-core/70 bg-emerald-core/15 text-emerald-glow shadow-[0_0_0_1px_rgba(52,211,153,0.25),0_8px_24px_-12px_rgba(52,211,153,0.55)]"
                  : "border-border/50 bg-card/50 text-mist hover:border-border hover:text-pearl"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{c.label}</span>
              {n > 0 && (
                <span
                  className={`ml-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-bold ${
                    active ? "bg-emerald-glow/20 text-emerald-glow" : "bg-card text-mist"
                  }`}
                >
                  {n}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Body */}
      <div className="px-4 pt-1">
        {albums === null && (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/5] rounded-3xl bg-card/60" />
            ))}
          </div>
        )}

        {albums && albums.length === 0 && <PremiumEmptyState onCreate={() => setOpen(true)} />}

        {albums && albums.length > 0 && filtered.length === 0 && (
          <div className="mx-2 my-10 rounded-3xl border border-border/50 bg-card/40 p-6 text-center">
            <p className="font-display text-base font-semibold text-pearl">No memories here yet</p>
            <p className="mt-1 text-[12px] text-mist">
              Try another category or capture a new one.
            </p>
          </div>
        )}

        {albums && filtered.length > 0 && (
          <div className="grid grid-cols-2 gap-3">
            {filtered.map((a, i) => (
              <AlbumCard
                key={a.id}
                album={a}
                onClick={() => {
                  track(a.cover_url ? "gallery_album_card_tap" : "gallery_dynamic_cover_tap", {
                    album_id: a.id,
                    album_type: a.album_type,
                    position: i,
                    category: cat,
                  });
                  nav({ to: "/gallery/$albumId", params: { albumId: a.id } });
                }}
                delay={i * 0.04}
              />
            ))}
          </div>
        )}
      </div>

      {open && (
        <CreateAlbumSheet
          suggestion={suggestion}
          onClose={() => {
            setOpen(false);
            setSuggestion(null);
          }}
          onCreated={(a) => nav({ to: "/gallery/$albumId", params: { albumId: a.id } })}
        />
      )}

    </div>
  );
}

function AlbumCard({
  album,
  onClick,
  delay,
}: {
  album: Album;
  onClick: () => void;
  delay: number;
}) {
  const cat = CATEGORIES.find((c) => c.key === album.album_type);
  const Icon = cat?.icon ?? Sparkles;
  return (
    <motion.button
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      whileTap={{ scale: 0.97 }}
      whileHover={{ y: -3 }}
      onClick={onClick}
      className="group relative aspect-[4/5] overflow-hidden rounded-[28px] border border-border/60 bg-card text-left shadow-elegant transition-[box-shadow,border-color] duration-300 hover:border-emerald-core/50 hover:shadow-[0_24px_60px_-22px_rgba(16,185,129,0.45)] transform-gpu"
    >
      {/* LAYER 1 — full-bleed cinematic cover */}
      <div className="absolute inset-0">
        {album.cover_url ? (
          <SmartImage
            src={album.cover_url}
            alt={album.title}
            width={320}
            sizes="(max-width: 640px) 50vw, 320px"
            surface="gallery-albums"
            className="h-full w-full object-cover object-center transition-transform duration-[700ms] ease-out group-hover:scale-[1.06]"
          />
        ) : (
          <DynamicCover
            seed={album.cover_seed ?? album.id}
            albumType={album.album_type}
            sport={album.sport}
            title={album.title}
            itemCount={album.item_count ?? 0}
          />
        )}
      </div>

      {/* LAYER 2 — readability + atmosphere overlays (only over real photos) */}
      {album.cover_url && (
        <>
          {/* top vignette */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-black/55 via-black/15 to-transparent"
          />
          {/* bottom readability gradient */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
          />
          {/* emerald neon atmosphere */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
            style={{
              background:
                "radial-gradient(120% 80% at 50% 110%, rgba(16,185,129,0.28) 0%, transparent 55%)",
              mixBlendMode: "screen",
            }}
          />
          {/* inner emerald edge */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[28px] ring-1 ring-inset ring-emerald-core/0 transition-[box-shadow,--tw-ring-color] duration-500 group-hover:ring-emerald-core/30"
            style={{ boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.06)" }}
          />
        </>
      )}

      {/* LAYER 3 — metadata */}
      <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between p-2.5">
        <span className="flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-pearl backdrop-blur-md">
          <Icon className="h-2.5 w-2.5" />
          {cat?.label ?? album.album_type}
        </span>
        <span className="grid h-6 w-6 place-items-center rounded-full border border-white/15 bg-black/55 text-pearl backdrop-blur-md">
          {album.is_public ? <Globe2 className="h-3 w-3" /> : <Lock className="h-3 w-3 text-amber-300" />}
        </span>
      </div>

      {album.cover_url && (
        <div className="absolute inset-x-0 bottom-0 z-10 p-3">
          <h3
            className="line-clamp-2 font-display text-sm font-bold leading-tight text-pearl"
            style={{ textShadow: "0 2px 10px rgba(0,0,0,0.65), 0 1px 2px rgba(0,0,0,0.85)" }}
          >
            {album.title}
          </h3>
          <p
            className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-pearl/85"
            style={{ textShadow: "0 1px 4px rgba(0,0,0,0.7)" }}
          >
            {new Date(album.created_at).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
            {album.sport && <span className="ml-1.5 text-emerald-glow">· {album.sport}</span>}
            {typeof album.item_count === "number" && album.item_count > 0 && (
              <span className="ml-1.5 text-mist">· {album.item_count}</span>
            )}
          </p>
        </div>
      )}

      {/* metallic gold reflection on prestige albums */}
      {(album.album_type === "achievement" || album.album_type === "tournament") && (
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-[28px] opacity-80"
          style={{
            background:
              "linear-gradient(135deg, transparent 30%, rgba(250,204,21,0.22) 48%, rgba(255,255,255,0.08) 52%, transparent 70%)",
            mixBlendMode: "screen",
          }}
        />
      )}
    </motion.button>
  );
}


function PremiumEmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="relative mx-1 mt-6 overflow-hidden rounded-[28px] border border-border/60 bg-gradient-to-br from-emerald-deep/30 via-onyx to-onyx p-6 text-center"
    >
      <div
        aria-hidden
        className="absolute -top-16 left-1/2 h-48 w-48 -translate-x-1/2 rounded-full bg-emerald-core/30 blur-3xl"
      />
      <div
        aria-hidden
        className="absolute bottom-0 right-0 h-32 w-32 rounded-full bg-amber-300/15 blur-3xl"
      />
      <div className="relative">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-3xl border border-emerald-core/40 bg-emerald-core/15 shadow-emerald-soft">
          <Sparkles className="h-7 w-7 text-emerald-glow" />
        </div>
        <h2 className="mt-4 font-display text-xl font-bold text-pearl">
          Your journey starts with one session.
        </h2>
        <p className="mx-auto mt-1.5 max-w-[30ch] text-[13px] leading-snug text-mist">
          Build memories through discipline and brotherhood. MVP nights, deen mornings, cup-day
          wins — they all live here.
        </p>

        <div className="mt-5 grid grid-cols-3 gap-2 text-left">
          {[
            { label: "Sessions", icon: Calendar },
            { label: "Brotherhood", icon: HeartHandshake },
            { label: "Tournaments", icon: Trophy },
          ].map((p) => {
            const Icon = p.icon;
            return (
              <div
                key={p.label}
                className="rounded-2xl border border-border/50 bg-card/40 p-3 backdrop-blur"
              >
                <Icon className="h-4 w-4 text-emerald-glow" />
                <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.15em] text-pearl">
                  {p.label}
                </p>
              </div>
            );
          })}
        </div>

        <button
          onClick={onCreate}
          className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-gradient-emerald px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-onyx shadow-emerald-soft transition active:scale-95"
        >
          <Plus className="h-4 w-4" />
          Capture first memory
        </button>
      </div>
    </motion.div>
  );
}

type Visibility = "private" | "session_only" | "club_only" | "public";

const TYPE_TAGLINE: Record<AlbumType, string> = {
  session: "Relive the energy.",
  tournament: "Moments that shaped the journey.",
  club: "Squad memories, etched in time.",
  brotherhood: "Capture the bond.",
  achievement: "Celebrate your growth.",
  deen: "Moments with purpose.",
};

const VIS_COPY: Record<Visibility, { label: string; help: string; icon: React.ElementType }> = {
  private: {
    label: "Private vault",
    help: "Stored privately in your personal vault.",
    icon: Lock,
  },
  session_only: {
    label: "Session only",
    help: "Only players from this session can relive this memory.",
    icon: Calendar,
  },
  club_only: {
    label: "Club only",
    help: "Visible only inside your club brotherhood.",
    icon: Users,
  },
  public: {
    label: "Public",
    help: "Shared with the whole ILWIR community.",
    icon: Globe2,
  },
};

function CreateAlbumSheet({
  suggestion,
  onClose,
  onCreated,
}: {
  suggestion: MemorySuggestion | null;
  onClose: () => void;
  onCreated: (a: Album) => void;
}) {
  useKeyboardInset();
  const [title, setTitle] = useState(suggestion?.suggestedTitle ?? "");
  const [desc, setDesc] = useState("");
  const [type, setType] = useState<AlbumType>(suggestion?.session ? "session" : "session");
  const [sport, setSport] = useState(suggestion?.sport ?? "");
  const [sessionId, setSessionId] = useState<string | "">(suggestion?.session?.id ?? "");
  const [clubId, setClubId] = useState<string | "">(suggestion?.session?.club_id ?? "");
  const [visibility, setVisibility] = useState<AlbumVisibility>(
    suggestion?.session ? "session_only" : "public",
  );
  const [sessions, setSessions] = useState<LinkOption[]>([]);
  const [clubs, setClubs] = useState<LinkOption[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [metas, setMetas] = useState<(MediaMeta | undefined)[]>([]);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [phase, setPhase] = useState<
    "idle" | "creating" | "uploading" | "processing" | "success" | "error"
  >("idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const cameraVideoRef = useRef<HTMLInputElement | null>(null);
  const addMoreRef = useRef<HTMLInputElement | null>(null);
  const creating = phase === "creating" || phase === "uploading" || phase === "processing";
  const success = phase === "success";


  useEffect(() => {
    listMyRecentSessions().then(setSessions).catch(() => {});
    listMyClubs().then(setClubs).catch(() => {});
  }, []);

  // Build dynamic visibility options based on linking (auto-removes invalid combos).
  const visOptions: AlbumVisibility[] = useMemo(() => {
    const out: AlbumVisibility[] = [];
    if (sessionId) out.push("session_only");
    if (clubId) out.push("club_only");
    out.push("public", "private");
    return out;
  }, [sessionId, clubId]);

  // Enforce a valid selection whenever options change.
  useEffect(() => {
    if (!visOptions.includes(visibility)) setVisibility(visOptions[0] ?? "public");
  }, [visOptions, visibility]);


  const addFiles = async (
    incoming: FileList | File[] | null,
    source: "drop" | "picker" | "camera_photo" | "camera_video" = "picker",
  ) => {
    if (!incoming) return;
    const arr = Array.from(incoming).slice(0, 20 - files.length);
    if (!arr.length) return;

    const accepted: File[] = [];
    const acceptedPreviews: string[] = [];
    const acceptedMetas: (MediaMeta | undefined)[] = [];

    for (const f of arr) {
      const res = await validateMedia(f);
      if (!res.ok) {
        toast.error(res.reason);
        track("gallery_media_rejected", {
          source,
          reason: res.code,
          message: res.reason,
          size: f.size,
          mime: f.type || "unknown",
        });
        continue;
      }
      accepted.push(f);
      if (res.kind === "photo") {
        acceptedPreviews.push(URL.createObjectURL(f));
        acceptedMetas.push(undefined);
        track("gallery_media_accepted", {
          source,
          kind: "photo",
          size: f.size,
          mime: f.type,
        });
      } else {
        acceptedPreviews.push(res.meta?.thumbnailUrl ?? "");
        acceptedMetas.push(res.meta);
        track("gallery_media_accepted", {
          source,
          kind: "video",
          size: f.size,
          mime: f.type,
          duration_s: Math.round(res.meta?.duration ?? 0),
          width: res.meta?.width,
          height: res.meta?.height,
        });
      }
    }

    if (!accepted.length) return;
    setFiles((prev) => [...prev, ...accepted]);
    setPreviews((prev) => [...prev, ...acceptedPreviews]);
    setMetas((prev) => [...prev, ...acceptedMetas]);
  };

  const removeFile = (i: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== i));
    setPreviews((prev) => {
      if (prev[i]) URL.revokeObjectURL(prev[i]);
      return prev.filter((_, idx) => idx !== i);
    });
    setMetas((prev) => prev.filter((_, idx) => idx !== i));
  };

  const moveFile = (from: number, dir: -1 | 1) => {
    const to = from + dir;
    if (to < 0 || to >= files.length) return;
    const reorder = <T,>(arr: T[]) => {
      const next = arr.slice();
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    };
    setFiles(reorder);
    setPreviews(reorder);
    setMetas(reorder);
  };


  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      previews.forEach((p) => p && URL.revokeObjectURL(p));
      if (coverPreview) URL.revokeObjectURL(coverPreview);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || creating) return;
    setErrMsg(null);
    setPhase("creating");
    try {
      const a = await createAlbum({
        title,
        description: desc,
        album_type: type,
        sport: sport || null,
        session_id: sessionId || null,
        club_id: clubId || null,
        visibility,
        coverFile,
      });
      track("gallery_album_create", {
        album_id: a.id,
        album_type: a.album_type,
        visibility: a.visibility,
        has_session: Boolean(a.session_id),
        has_club: Boolean(a.club_id),
        has_sport: Boolean(a.sport),
        initial_media_count: files.length,
      });

      if (files.length) {
        setPhase("uploading");
        const t0 = performance.now();
        try {
          await uploadItems(a.id, files, {
            onProgress: (done, total) => {
              const pct = Math.round((done / Math.max(total, 1)) * 100);
              setUploadPct(pct);
              if (pct >= 100) setPhase("processing");
            },
          });
          files.forEach((f, i) => {
            const isVid = f.type.startsWith("video/");
            track("gallery_upload_outcome", {
              album_id: a.id,
              outcome: "success",
              kind: isVid ? "video" : "photo",
              size: f.size,
              mime: f.type,
              duration_s: isVid ? Math.round(metas[i]?.duration ?? 0) : undefined,
              total_ms: Math.round(performance.now() - t0),
            });
          });
        } catch (uploadErr) {
          track("gallery_upload_outcome", {
            album_id: a.id,
            outcome: "error",
            count: files.length,
            message: (uploadErr as Error).message,
            total_ms: Math.round(performance.now() - t0),
          });
          throw uploadErr;
        }
      }

      setPhase("success");
      haptic([18, 30, 18]);
      toast.success(files.length ? "Memory secured ✨" : "Memory album created");
      setTimeout(() => onCreated(a), 720);
    } catch (err) {
      const msg = (err as Error).message ?? "Something went wrong";
      setErrMsg(msg);
      setPhase("error");
      toast.error(msg);
    }
  };

  const typeOptions = CATEGORIES.filter((c) => c.key !== "all");
  const VisIcon = VIS_COPY[visibility].icon;
  const circumference = 2 * Math.PI * 22;
  const dash = circumference * (uploadPct / 100);
  const clipCount = files.filter((f) => f.type.startsWith("video/")).length;
  const photoCount = files.length - clipCount;
  const summary = files.length
    ? [
        `${files.length} ${files.length === 1 ? "memory" : "memories"} added`,
        clipCount ? `${clipCount} ${clipCount === 1 ? "clip" : "clips"}` : null,
        sport || null,
      ]
        .filter(Boolean)
        .join(" • ")
    : null;


  return (
    <div
      className="fixed inset-0 z-[80] grid place-items-end bg-black/75 backdrop-blur-md sm:place-items-center"
      onClick={onClose}
    >
      <motion.form
        initial={{ y: 28, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 28, opacity: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 34, mass: 0.7 }}
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0, bottom: 0.4 }}
        onDragEnd={(_, info) => {
          if (info.offset.y > 120 || info.velocity.y > 600) onClose();
        }}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="relative flex w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-border bg-onyx shadow-elegant transform-gpu will-change-transform sm:rounded-3xl"
        style={{
          maxHeight: "calc(100dvh - var(--kb-inset, 0px) - 16px)",
        }}
      >
        {/* ── Premium header ─────────────────────────── */}
        <div
          className="relative shrink-0 border-b border-border/50 bg-onyx/95 px-5 pb-3 pt-3 backdrop-blur"
          style={{ paddingTop: "calc(env(safe-area-inset-top) * 0.25 + 0.75rem)" }}
        >
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-border sm:hidden" />
          <div className="flex items-center justify-between">
            <div className="h-8 w-8" aria-hidden />
            <div className="text-center">
              <p className="font-display text-[15px] font-bold text-pearl">New Memory</p>
              <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-glow">
                {TYPE_TAGLINE[type]}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="group relative grid h-8 w-8 place-items-center rounded-full border border-emerald-core/30 bg-card/70 text-pearl shadow-[0_0_0_1px_rgba(52,211,153,0.18),0_0_18px_-4px_rgba(52,211,153,0.5)] transition active:scale-90"
            >
              <X className="h-4 w-4" />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-full opacity-0 transition group-hover:opacity-100"
                style={{ boxShadow: "0 0 22px -2px rgba(52,211,153,0.55)" }}
              />
            </button>
          </div>
        </div>

        {/* ── Scrollable body ─────────────────────────── */}
        <div
          className="flex-1 overflow-y-auto px-5 pt-4"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + var(--kb-inset, 0px) + 5.75rem)" }}
        >
        {suggestion?.session && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-core/40 bg-emerald-core/10 px-3 py-2 text-[11px] text-emerald-glow">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-2">
              Session just wrapped — we&apos;ve prefilled a memory from{" "}
              <span className="font-semibold text-pearl">{suggestion.session.title}</span>.
            </span>
          </div>
        )}

        {/* ── Upload hero ─────────────────────────── */}
        <div className="relative">
          <div
            className="pointer-events-none absolute -inset-1 rounded-[28px] opacity-70 blur-xl"
            style={{
              background:
                "conic-gradient(from 120deg, rgba(52,211,153,0.35), rgba(250,204,21,0.25), rgba(52,211,153,0.35))",
            }}
            aria-hidden
          />
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files, "drop");
            }}
            className={`relative block cursor-pointer overflow-hidden rounded-[24px] border bg-gradient-to-br from-emerald-deep/40 via-onyx to-onyx p-5 backdrop-blur transition ${
              dragOver
                ? "border-emerald-glow shadow-[0_0_0_2px_rgba(52,211,153,0.45),0_20px_50px_-20px_rgba(52,211,153,0.6)]"
                : "border-emerald-core/40 shadow-[0_0_0_1px_rgba(52,211,153,0.18),0_18px_40px_-22px_rgba(0,0,0,0.7)]"
            }`}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{
                background:
                  "linear-gradient(135deg, transparent 30%, rgba(250,204,21,0.12) 50%, transparent 70%)",
              }}
            />
            <motion.div
              aria-hidden
              animate={{ scale: [1, 1.15, 1], opacity: [0.4, 0.7, 0.4] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
              className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-emerald-glow/30 blur-2xl"
            />

            <AnimatePresence mode="wait">
              {phase === "success" ? (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="relative grid place-items-center py-6"
                >
                  <motion.div
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: [0.5, 1.15, 1], opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 16 }}
                    className="grid h-16 w-16 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft"
                  >
                    <Check className="h-8 w-8" strokeWidth={3} />
                  </motion.div>
                  <motion.div
                    aria-hidden
                    className="absolute h-16 w-16 rounded-full border border-emerald-glow"
                    initial={{ scale: 1, opacity: 0.6 }}
                    animate={{ scale: 2.4, opacity: 0 }}
                    transition={{ duration: 1.2, ease: "easeOut" }}
                  />
                  <p className="mt-3 font-display text-sm font-bold text-pearl">Memory secured</p>
                </motion.div>
              ) : phase === "uploading" || phase === "processing" ? (
                <motion.div
                  key="uploading"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="relative grid place-items-center py-6"
                >
                  <svg viewBox="0 0 56 56" className="h-14 w-14 -rotate-90">
                    <circle cx="28" cy="28" r="22" stroke="rgba(255,255,255,0.08)" strokeWidth="4" fill="none" />
                    <circle
                      cx="28"
                      cy="28"
                      r="22"
                      stroke="url(#g)"
                      strokeWidth="4"
                      fill="none"
                      strokeLinecap="round"
                      strokeDasharray={`${dash} ${circumference}`}
                    />
                    <defs>
                      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#34d399" />
                        <stop offset="100%" stopColor="#facc15" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <p className="mt-2 text-[11px] uppercase tracking-[0.2em] text-emerald-glow">
                    {phase === "processing" ? "Processing…" : `Securing ${uploadPct}%`}
                  </p>
                </motion.div>
              ) : phase === "error" ? (
                <motion.div
                  key="error"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="relative flex items-center gap-3"
                >
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-rose-500/40 bg-rose-500/15 text-rose-300">
                    <AlertCircle className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold text-pearl">Upload paused</p>
                    <p className="line-clamp-2 text-[11px] text-mist">
                      {errMsg ?? "Something interrupted the upload. Your selection is safe."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      submit();
                    }}
                    className="relative z-10 shrink-0 rounded-full border border-emerald-core/50 bg-emerald-core/15 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-glow"
                  >
                    <RotateCw className="mr-1 inline h-3 w-3" />
                    Retry
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="relative flex items-center gap-4"
                >
                  <motion.div
                    animate={{ y: [0, -3, 0] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                    className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-emerald-core/40 bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                  >
                    <Plus className="h-6 w-6" />
                  </motion.div>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-bold text-pearl">
                      Drop photos, tap to capture
                    </p>
                    <p className="mt-0.5 text-[11px] text-mist">
                      Multi-photo · drag &amp; drop · camera · gallery
                    </p>
                    {files.length > 0 && (
                      <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-emerald-glow">
                        {files.length} ready
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {phase !== "success" && phase !== "uploading" && phase !== "processing" && (
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={(e) => {
                  addFiles(e.target.files, "picker");
                  e.target.value = "";
                }}
                className="absolute inset-0 cursor-pointer opacity-0"
                aria-label="Add memory media"
              />
            )}
          </label>

          {/* Direct camera capture (mobile) */}
          {phase !== "success" && (
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald-core/40 bg-card/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-pearl transition active:scale-[0.98]"
              >
                <Camera className="h-3.5 w-3.5 text-emerald-glow" />
                Photo
              </button>
              <button
                type="button"
                onClick={() => cameraVideoRef.current?.click()}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-gold-core/40 bg-card/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-pearl transition active:scale-[0.98]"
              >
                <Camera className="h-3.5 w-3.5 text-gold-core" />
                Video
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    const f = e.target.files[0];
                    track("gallery_camera_capture", {
                      source: "create_sheet",
                      kind: "photo",
                      size: f.size,
                      mime: f.type,
                    });
                    addFiles(e.target.files, "camera_photo");
                  }
                  e.target.value = "";
                }}
                className="hidden"
                aria-hidden
              />
              <input
                ref={cameraVideoRef}
                type="file"
                accept="video/*"
                capture="environment"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    const f = e.target.files[0];
                    track("gallery_camera_capture", {
                      source: "create_sheet",
                      kind: "video",
                      size: f.size,
                      mime: f.type,
                    });
                    addFiles(e.target.files, "camera_video");
                  }
                  e.target.value = "";
                }}
                className="hidden"
                aria-hidden
              />
            </div>
          )}

          {/* Memory preview grid */}
          {files.length > 0 && phase !== "success" && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-3"
            >
              <div className="mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.18em]">
                <span className="font-semibold text-emerald-glow">{summary}</span>
                <span className="text-mist">{files.length}/20</span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                <AnimatePresence initial={false}>
                  {previews.map((p, i) => {
                    const file = files[i];
                    const isVideo = file?.type.startsWith("video/") ?? false;
                    const meta = metas[i];
                    const hasThumb = Boolean(p);
                    const dur = formatDuration(meta?.duration);
                    return (
                      <motion.div
                        key={`${i}-${file?.name}-${file?.size}`}
                        layout
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ type: "spring", stiffness: 360, damping: 28 }}
                        className="group relative aspect-square overflow-hidden rounded-2xl border border-emerald-core/30 bg-card shadow-[0_0_0_1px_rgba(52,211,153,0.12),0_10px_30px_-18px_rgba(0,0,0,0.8)] transform-gpu"
                      >
                        {/* gold edge reflection */}
                        <div
                          aria-hidden
                          className="pointer-events-none absolute inset-0 opacity-50"
                          style={{
                            background:
                              "linear-gradient(135deg, transparent 35%, rgba(250,204,21,0.18) 50%, transparent 65%)",
                            mixBlendMode: "screen",
                          }}
                        />
                        {hasThumb ? (
                          <img
                            src={p}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.06]"
                          />
                        ) : (
                          <div className="grid h-full w-full place-items-center">
                            <Film className="h-6 w-6 text-emerald-glow" />
                          </div>
                        )}
                        {isVideo && (
                          <div className="pointer-events-none absolute inset-0 grid place-items-center">
                            <div className="grid h-7 w-7 place-items-center rounded-full bg-black/55 backdrop-blur">
                              <Film className="h-3.5 w-3.5 text-pearl" />
                            </div>
                          </div>
                        )}
                        {/* media type chip */}
                        <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full border border-white/15 bg-black/60 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.14em] text-pearl backdrop-blur">
                          {isVideo ? (dur || "Clip") : `#${i + 1}`}
                        </span>
                        {/* remove */}
                        <button
                          type="button"
                          onClick={() => removeFile(i)}
                          className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-black/75 text-pearl backdrop-blur transition active:scale-90"
                          aria-label="Remove memory"
                        >
                          <X className="h-3 w-3" />
                        </button>
                        {/* reorder */}
                        <div className="absolute inset-x-1 bottom-1 flex items-center justify-between opacity-0 transition group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => moveFile(i, -1)}
                            disabled={i === 0}
                            className="grid h-5 w-5 place-items-center rounded-full bg-black/70 text-pearl disabled:opacity-30"
                            aria-label="Move left"
                          >
                            <ChevronLeft className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveFile(i, 1)}
                            disabled={i === files.length - 1}
                            className="grid h-5 w-5 place-items-center rounded-full bg-black/70 text-pearl disabled:opacity-30"
                            aria-label="Move right"
                          >
                            <ChevronLeft className="h-3 w-3 rotate-180" />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                  {files.length < 20 && (
                    <motion.button
                      key="add-more"
                      type="button"
                      layout
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      onClick={() => addMoreRef.current?.click()}
                      className="group relative grid aspect-square place-items-center rounded-2xl border border-dashed border-emerald-core/40 bg-card/40 text-emerald-glow transition active:scale-[0.96]"
                      aria-label="Add more memories"
                    >
                      <Plus className="h-5 w-5" />
                      <span className="absolute bottom-1 text-[8px] font-bold uppercase tracking-[0.14em] text-mist">
                        Add more
                      </span>
                      <input
                        ref={addMoreRef}
                        type="file"
                        accept="image/*,video/*"
                        multiple
                        onChange={(e) => {
                          addFiles(e.target.files, "picker");
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </div>

        {/* ── Divider ── */}
        <div
          aria-hidden
          className="my-6 h-px w-full"
          style={{
            background:
              "linear-gradient(90deg, transparent, rgba(52,211,153,0.35), transparent)",
          }}
        />

        {/* ── Memory type ─────────────────────────── */}
        <Section label="Memory type" hint="What kind of moment is this?">
          <div className="grid grid-cols-3 gap-2">
            {typeOptions.map((t) => {
              const Icon = t.icon;
              const active = type === t.key;
              return (
                <button
                  type="button"
                  key={t.key}
                  onClick={() => setType(t.key as AlbumType)}
                  className={`flex flex-col items-center gap-1 rounded-2xl border p-3 text-[10px] font-bold uppercase tracking-[0.12em] transition ${
                    active
                      ? "border-emerald-core/70 bg-emerald-core/15 text-emerald-glow shadow-[0_0_0_1px_rgba(52,211,153,0.25)]"
                      : "border-border/60 bg-card/50 text-mist"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </Section>

        <Section label="Title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            required
            placeholder="Sunday cup final — brotherhood"
            className="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
          />
        </Section>

        <Section label="Sport">
          <input
            value={sport}
            onChange={(e) => setSport(e.target.value)}
            placeholder="football"
            maxLength={32}
            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl outline-none focus:border-emerald-core"
          />
        </Section>

        <Section label="Album cover" hint="The face of this memory">
          <div className="flex items-center gap-3 rounded-2xl border border-emerald-core/30 bg-card/60 p-3">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="relative grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-emerald-core/40 bg-gradient-to-br from-emerald-deep/40 via-onyx to-onyx text-emerald-glow transition active:scale-[0.97]"
              aria-label="Choose cover image"
            >
              {coverPreview ? (
                <>
                  <img src={coverPreview} alt="" className="h-full w-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1 py-0.5 text-[8px] font-bold uppercase tracking-[0.18em] text-pearl">
                    Cover
                  </span>
                </>
              ) : (
                <div className="flex flex-col items-center gap-0.5">
                  <Camera className="h-5 w-5" />
                  <span className="text-[8px] font-bold uppercase tracking-[0.14em]">Add</span>
                </div>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[13px] font-bold text-pearl">
                {coverPreview ? "Cover chosen" : "Choose the face of this memory"}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-mist">
                {coverPreview
                  ? "Represents the whole album. You can change it anytime."
                  : "Skip to auto-generate a cinematic cover — change later anytime."}
              </p>
              {coverPreview && (
                <button
                  type="button"
                  onClick={() => {
                    if (coverPreview) URL.revokeObjectURL(coverPreview);
                    setCoverPreview(null);
                    setCoverFile(null);
                  }}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-border/60 bg-card px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-mist"
                >
                  <X className="h-3 w-3" /> Remove
                </button>
              )}
            </div>
          </div>
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              if (coverPreview) URL.revokeObjectURL(coverPreview);
              setCoverFile(f);
              setCoverPreview(URL.createObjectURL(f));
            }}
            className="hidden"
          />
        </Section>



        {(sessions.length > 0 || clubs.length > 0) && (
          <Section label="Link this memory" hint="Connect it to where it happened">
            {sessions.length > 0 && (
              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
              >
                <option value="">— No linked session —</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            )}
            {clubs.length > 0 && (
              <select
                value={clubId}
                onChange={(e) => setClubId(e.target.value)}
                className="mt-2 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
              >
                <option value="">— No linked club —</option>
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
          </Section>
        )}

        <Section label="Who can see this memory?">
          <div className="grid grid-cols-2 gap-2">
            {visOptions.map((v) => {
              const { label, icon: Icon } = VIS_COPY[v];
              const active = visibility === v;
              return (
                <button
                  type="button"
                  key={v}
                  onClick={() => setVisibility(v)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-[11px] font-semibold transition ${
                    active
                      ? "border-emerald-core/70 bg-emerald-core/15 text-emerald-glow"
                      : "border-border/60 bg-card/50 text-mist"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="line-clamp-1">{label}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-mist">
            <VisIcon className="mt-0.5 h-3 w-3 shrink-0 text-emerald-glow" />
            {VIS_COPY[visibility].help}
          </p>
        </Section>

        <Section label="Description" hint="Optional — what made this moment matter?">
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="What made this moment matter?"
            className="w-full resize-none rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
          />
        </Section>
        </div>

        {/* ── Sticky footer ─────────────────────────── */}
        <div
          className="shrink-0 border-t border-border/50 bg-onyx/95 px-5 pb-3 pt-3 backdrop-blur"
          style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + var(--kb-inset, 0px) + 0.75rem)" }}
        >
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={creating}
              className="flex-1 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.18em] text-mist disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating || !title.trim()}
              className="flex-[1.4] rounded-full bg-gradient-emerald px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.18em] text-onyx shadow-emerald-soft transition active:scale-[0.98] disabled:opacity-50"
            >
              {phase === "creating"
                ? "Creating…"
                : phase === "uploading"
                ? `Securing ${uploadPct}%`
                : phase === "processing"
                ? "Processing…"
                : phase === "success"
                ? "Secured ✨"
                : files.length
                ? "Secure memory"
                : "Create memory"}
            </button>
          </div>
        </div>
      </motion.form>
    </div>
  );
}

function Section({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mt-5 first:mt-0">
      <div className="mb-2 flex items-baseline justify-between">
        <label className="block text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
          {label}
        </label>
        {hint && <span className="text-[10px] text-mist/70">{hint}</span>}
      </div>
      {children}
    </div>
  );
}


