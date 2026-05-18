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
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      whileTap={{ scale: 0.97 }}
      onClick={onClick}
      className="group relative aspect-[4/5] overflow-hidden rounded-3xl border border-border/60 bg-card text-left shadow-elegant transition hover:border-emerald-core/40 hover:shadow-emerald-soft"
    >
      {/* cover */}
      <div className="absolute inset-0">
        {album.cover_url ? (
          <SmartImage
            src={album.cover_url}
            alt={album.title}
            width={320}
            sizes="(max-width: 640px) 50vw, 320px"
            surface="gallery-albums"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.05]"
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
        {/* readability scrim only when there's a real photo */}
        {album.cover_url && (
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
        )}
      </div>

      {/* top chip row */}
      <div className="absolute inset-x-0 top-0 flex items-center justify-between p-2.5">
        <span className="flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-pearl backdrop-blur">
          <Icon className="h-2.5 w-2.5" />
          {cat?.label ?? album.album_type}
        </span>
        <span className="grid h-6 w-6 place-items-center rounded-full border border-white/15 bg-black/45 text-pearl backdrop-blur">
          {album.is_public ? <Globe2 className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
        </span>
      </div>

      {/* bottom meta (only over photo covers — DynamicCover already has title) */}
      {album.cover_url && (
        <div className="absolute inset-x-0 bottom-0 p-3">
          <h3 className="line-clamp-1 font-display text-sm font-bold text-pearl drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">
            {album.title}
          </h3>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-mist">
            {new Date(album.created_at).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
            {album.sport && <span className="ml-1.5 text-emerald-glow">· {album.sport}</span>}
          </p>
        </div>
      )}

      {/* gold prestige glint on achievement / tournament */}
      {(album.album_type === "achievement" || album.album_type === "tournament") && (
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-px rounded-3xl"
          style={{
            background:
              "linear-gradient(135deg, transparent 35%, rgba(250,204,21,0.18) 50%, transparent 65%)",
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
  const [dragOver, setDragOver] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [phase, setPhase] = useState<
    "idle" | "creating" | "uploading" | "processing" | "success" | "error"
  >("idle");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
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


  const addFiles = (incoming: FileList | File[] | null) => {
    if (!incoming) return;
    const arr = Array.from(incoming).slice(0, 20 - files.length);
    if (!arr.length) return;
    setFiles((prev) => [...prev, ...arr]);
    setPreviews((prev) => [
      ...prev,
      ...arr.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : "")),
    ]);
  };

  const removeFile = (i: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== i));
    setPreviews((prev) => {
      if (prev[i]) URL.revokeObjectURL(prev[i]);
      return prev.filter((_, idx) => idx !== i);
    });
  };

  const moveFile = (from: number, dir: -1 | 1) => {
    const to = from + dir;
    if (to < 0 || to >= files.length) return;
    setFiles((prev) => {
      const next = prev.slice();
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
    setPreviews((prev) => {
      const next = prev.slice();
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
  };

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      previews.forEach((p) => p && URL.revokeObjectURL(p));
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
        await uploadItems(a.id, files, {
          onProgress: (done, total) => {
            const pct = Math.round((done / Math.max(total, 1)) * 100);
            setUploadPct(pct);
            if (pct >= 100) setPhase("processing");
          },
        });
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
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 360, damping: 34, mass: 0.7 }}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-y-auto rounded-t-[28px] border border-border bg-onyx p-5 shadow-elegant transform-gpu will-change-transform [contain:layout_paint] sm:rounded-3xl"
        style={{
          // Keyboard-safe + safe-area: cap height to the visible viewport and
          // pad bottom so the submit button never hides under the OS keyboard.
          maxHeight: "calc(100dvh - var(--kb-inset, 0px) - 16px)",
          paddingBottom: "calc(env(safe-area-inset-bottom) + var(--kb-inset, 0px) + 1.25rem)",
        }}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" />
        {suggestion?.session && (
          <div className="mb-3 flex items-center gap-2 rounded-2xl border border-emerald-core/40 bg-emerald-core/10 px-3 py-2 text-[11px] text-emerald-glow">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-2">
              Session just wrapped — we&apos;ve prefilled a memory from{" "}
              <span className="font-semibold text-pearl">{suggestion.session.title}</span>.
            </span>
          </div>
        )}
        <h2 className="font-display text-lg font-bold text-pearl">New memory</h2>
        <p className="text-xs text-mist">{TYPE_TAGLINE[type]}</p>


        {/* ── Premium upload hero ─────────────────────────── */}
        <div className="relative mt-4">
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
              addFiles(e.dataTransfer.files);
            }}
            className={`relative block cursor-pointer overflow-hidden rounded-[24px] border bg-gradient-to-br from-emerald-deep/40 via-onyx to-onyx p-5 backdrop-blur transition ${
              dragOver
                ? "border-emerald-glow shadow-[0_0_0_2px_rgba(52,211,153,0.45),0_20px_50px_-20px_rgba(52,211,153,0.6)]"
                : "border-emerald-core/40 shadow-[0_0_0_1px_rgba(52,211,153,0.18),0_18px_40px_-22px_rgba(0,0,0,0.7)]"
            }`}
          >
            {/* gold reflection */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-60"
              style={{
                background:
                  "linear-gradient(135deg, transparent 30%, rgba(250,204,21,0.12) 50%, transparent 70%)",
              }}
            />
            {/* energy particle */}
            <motion.div
              aria-hidden
              animate={{ scale: [1, 1.15, 1], opacity: [0.4, 0.7, 0.4] }}
              transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
              className="absolute -right-6 -top-6 h-24 w-24 rounded-full bg-emerald-glow/30 blur-2xl"
            />

            {success ? (
              <div className="relative grid place-items-center py-6">
                <motion.div
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 18 }}
                  className="grid h-16 w-16 place-items-center rounded-full bg-gradient-emerald text-onyx shadow-emerald-soft"
                >
                  <Sparkles className="h-7 w-7" />
                </motion.div>
                <p className="mt-3 font-display text-sm font-bold text-pearl">Memory secured</p>
              </div>
            ) : creating && files.length ? (
              <div className="relative grid place-items-center py-6">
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
                  Securing {uploadPct}%
                </p>
              </div>
            ) : (
              <div className="relative flex items-center gap-4">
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
              </div>
            )}
            <input
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
              className="absolute inset-0 cursor-pointer opacity-0"
              aria-label="Add memory media"
            />
          </label>

          {/* Direct camera capture (mobile) */}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald-core/40 bg-card/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-pearl transition active:scale-[0.98]"
            >
              <Camera className="h-3.5 w-3.5 text-emerald-glow" />
              Capture now
            </button>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
                track("gallery_camera_capture", { source: "create_sheet" });
              }}
              className="hidden"
              aria-hidden
            />
          </div>


          {/* Preview strip */}
          {previews.length > 0 && !success && (
            <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
              {previews.map((p, i) => (
                <div
                  key={i}
                  className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-card"
                >
                  {p ? (
                    <img src={p} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="grid h-full w-full place-items-center text-[10px] text-mist">
                      VIDEO
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => removeFile(i)}
                    className="absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-black/70 text-pearl"
                    aria-label="Remove"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Type grid with tagline ──────────────────────── */}
        <label className="mt-5 block text-[10px] uppercase tracking-[0.2em] text-mist">
          Memory type
        </label>
        <div className="mt-2 grid grid-cols-3 gap-2">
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

        <label className="mt-4 block text-[10px] uppercase tracking-[0.2em] text-mist">Title</label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          required
          placeholder="Sunday cup final — brotherhood"
          className="mt-1 w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
        />

        <div className="mt-3">
          <label className="block text-[10px] uppercase tracking-[0.2em] text-mist">Sport</label>
          <input
            value={sport}
            onChange={(e) => setSport(e.target.value)}
            placeholder="football"
            maxLength={32}
            className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-pearl outline-none focus:border-emerald-core"
          />
        </div>

        {sessions.length > 0 && (
          <>
            <label className="mt-3 block text-[10px] uppercase tracking-[0.2em] text-mist">
              Link to session (optional)
            </label>
            <select
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
            >
              <option value="">— None —</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </>
        )}

        {clubs.length > 0 && (
          <>
            <label className="mt-3 block text-[10px] uppercase tracking-[0.2em] text-mist">
              Link to club (optional)
            </label>
            <select
              value={clubId}
              onChange={(e) => setClubId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
            >
              <option value="">— None —</option>
              {clubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </>
        )}

        {/* ── Smart visibility selector ───────────────────── */}
        <label className="mt-4 block text-[10px] uppercase tracking-[0.2em] text-mist">
          Who can see this memory?
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2">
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

        <label className="mt-4 block text-[10px] uppercase tracking-[0.2em] text-mist">
          Description
        </label>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="What made this moment matter?"
          className="mt-1 w-full resize-none rounded-xl border border-border bg-card px-3.5 py-2.5 text-sm text-pearl outline-none focus:border-emerald-core"
        />

        <div className="mt-5 flex gap-2">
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
            className="flex-1 rounded-full bg-gradient-emerald px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.18em] text-onyx shadow-emerald-soft disabled:opacity-50"
          >
            {creating ? (files.length ? "Securing…" : "Creating…") : files.length ? "Secure memory" : "Create memory"}
          </button>
        </div>
      </motion.form>
    </div>
  );
}

