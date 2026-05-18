import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Copy,
  Share2,
  Loader2,
  Sparkles,
  Eye,
  Check,
  MapPin,
  Clock,
  Users,
  Zap,
  ShieldCheck,
  Download,
  Link2,
  MessageCircle,
  Instagram,
  ImageIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { buildIcs, downloadIcs } from "@/lib/ics";
import { tap, transitions } from "@/lib/motion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

/* ── ILWIR brand bits ──────────────────────────────────────────────── */
const PILLARS = [
  "Iman • Leadership • Workrate • Ikhlas • Respect",
  "Workrate over hype",
  "Brotherhood through sport",
  "Play with ikhlas",
  "Lead with discipline",
  "Respect everyone",
];
/* Five ILWIR pillars rendered as premium mini-chips on the poster.
 * Glyphs chosen to read as luxury sport iconography, not religious clichés. */
const FIVE_PILLARS: { label: string; glyph: string }[] = [
  { label: "IMAN",       glyph: "☾" },  // crescent
  { label: "LEADERSHIP", glyph: "✦" },  // honor star
  { label: "WORKRATE",   glyph: "⚡" }, // lightning
  { label: "IKHLAS",     glyph: "◇" },  // diamond
  { label: "RESPECT",    glyph: "⛨" },  // shield
];
const TAGLINES = [
  "Built through workrate.",
  "Brotherhood starts here.",
  "Elite mindset. Pure intentions.",
  "No ego. Just ILWIR.",
  "Play for barakah.",
];
const SPONSORS = ["ILWIR Sports", "Little Egypt Shop"];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/* Sport-aware atmosphere: palette + tagline pool + mood key.
 *   football  → STADIUM   (deep emerald field glow + spotlight pillars)
 *   basketball→ ARENA     (warm orange floodlights + halo)
 *   badminton → SPEED     (emerald speed-trail streaks)
 *   futsal    → INDOOR    (cool teal indoor cinematic)
 */
type Mood = "stadium" | "arena" | "speed" | "indoor";
type Palette = { accent: string; glow: string; label: string; mood: Mood };
function sportPalette(sport: string | null | undefined): Palette {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("basket"))
    return { accent: "#FF8A3D", glow: "#FFB070", label: "ARENA", mood: "arena" };
  if (s.includes("badmin"))
    return { accent: "#3DF5B4", glow: "#7CFFD2", label: "SPEED", mood: "speed" };
  if (s.includes("futsal"))
    return { accent: "#6CE7C8", glow: "#A7F3D9", label: "INDOOR", mood: "indoor" };
  return { accent: "#34D399", glow: "#86EFAC", label: "STADIUM", mood: "stadium" };
}
const SPORT_TAGLINES: Record<Mood, string[]> = {
  stadium: ["Stadium nights. Pure ILWIR.", "Built through workrate.", "No ego. Just ILWIR."],
  arena:   ["Bright lights. Quiet hearts.", "Run the floor with ikhlas.", "Elite mindset."],
  speed:   ["Every shuttle. Full intent.", "Sharp feet. Soft heart.", "Play with barakah."],
  indoor:  ["Indoor cinema. Outdoor brotherhood.", "Tight courts. Tight bonds.", "Lead with discipline."],
};

type SessionLite = {
  id: string;
  title: string;
  description?: string | null;
  venue_address?: string | null;
  venue_name?: string | null;
  start_at: string;
  end_at?: string | null;
  capacity?: number | null;
  sports?: { name?: string | null } | null;
  host?: { display_name?: string | null } | null;
  skill_level?: string | null;
  min_skill?: string | null;
  tags?: string[] | null;
  photographer?: boolean | null;
};

function fmtWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "long" });
  const date = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return { day, date, time, full: `${day} • ${time}` };
}

function sportEmoji(sport: string | null | undefined) {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("basket")) return "🏀";
  if (s.includes("badmin")) return "🏸";
  if (s.includes("futsal")) return "⚽";
  if (s.includes("foot")) return "⚽";
  if (s.includes("tennis")) return "🎾";
  if (s.includes("volley")) return "🏐";
  return "🏟️";
}

/* Session lifecycle for state-aware copy. */
type SessionState = "upcoming" | "live" | "completed";
function deriveState(session: SessionLite): SessionState {
  const now = Date.now();
  const start = new Date(session.start_at).getTime();
  const end = session.end_at
    ? new Date(session.end_at).getTime()
    : start + 90 * 60 * 1000;
  if (now < start) return "upcoming";
  if (now <= end) return "live";
  return "completed";
}

/* Deep-link validator: always returns an absolute, well-formed session URL.
 * Falls back to the canonical production URL when window is unavailable. */
const PROD_ORIGIN = "https://ilwirsports.com";
function buildSessionUrl(sessionId: string): string {
  const id = (sessionId ?? "").trim();
  if (!id) throw new Error("Missing session id");
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : PROD_ORIGIN;
  const candidate = `${origin.replace(/\/+$/, "")}/sessions/${encodeURIComponent(id)}`;
  try {
    // Throws on malformed URLs; guarantees the caller receives a valid link.
    return new URL(candidate).toString();
  } catch {
    return `${PROD_ORIGIN}/sessions/${encodeURIComponent(id)}`;
  }
}

function ctaForState(state: SessionState): string {
  if (state === "live") return "Live now — drop in:";
  if (state === "completed") return "Session ended — catch the next one:";
  return "Join the session:";
}

function buildWhatsAppCaption(
  session: SessionLite,
  url: string,
  opts: { isHost?: boolean; posterAttached?: boolean; state?: SessionState } = {},
) {
  const when = fmtWhen(session.start_at);
  const sport = session.sports?.name ?? "Session";
  const emoji = sportEmoji(sport);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const tagline = pick(TAGLINES);
  const host = session.host?.display_name?.trim();
  const state = opts.state ?? deriveState(session);
  const stateBadge =
    state === "live" ? "🔴 LIVE NOW\n" : state === "completed" ? "✅ Session ended\n" : "";
  const lead = opts.isHost
    ? `${emoji} I'm hosting an ILWIR session — come run with us`
    : `${emoji} Join me on ILWIR Sports`;
  const hostLine = host
    ? opts.isHost
      ? `👤 Hosted by ${host} (me)\n`
      : `👤 Hosted by ${host}\n`
    : "";
  const posterLine = opts.posterAttached
    ? `🎨 Poster attached\n`
    : `📝 Text-only invite (no poster)\n`;
  return (
    `${stateBadge}${lead}\n` +
    `${session.title} • ${sport}\n` +
    `${hostLine}` +
    `📍 ${venue}\n` +
    `🕒 ${when.day} • ${when.time}\n` +
    `${posterLine}` +
    `\nBuilt on:\nWorkrate • Brotherhood • Respect\n\n` +
    `${tagline}\n\n` +
    `${ctaForState(state)}\n${url}`
  );
}

function buildCopyMessage(
  session: SessionLite,
  url: string,
  opts: { isHost?: boolean; state?: SessionState } = {},
) {
  const when = fmtWhen(session.start_at);
  const sport = session.sports?.name ?? "Session";
  const emoji = sportEmoji(sport);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const host = session.host?.display_name?.trim();
  const state = opts.state ?? deriveState(session);
  const stateBadge =
    state === "live" ? "🔴 LIVE NOW\n\n" : state === "completed" ? "✅ Session ended\n\n" : "";
  const intro = opts.isHost
    ? `${emoji} I'm hosting an ILWIR session — join the brotherhood.`
    : `${emoji} You're invited to join our ILWIR session.`;
  const hostBlock = host
    ? opts.isHost
      ? `\n👤 Hosted by:\n${host} (me)\n`
      : `\n👤 Hosted by:\n${host}\n`
    : "";
  return (
    `${stateBadge}${intro}\n\n` +
    `Session:\n${session.title}${sport ? ` • ${sport}` : ""}\n` +
    `${hostBlock}\n` +
    `📍 Venue:\n${venue}\n\n` +
    `🕒 Time:\n${when.day} • ${when.time}\n\n` +
    `Built around:\nIman • Leadership • Workrate • Ikhlas • Respect\n\n` +
    `No ego. Just ILWIR.\n\n` +
    `${ctaForState(state)}\n${url}`
  );
}

/* ── Poster canvas renderer ────────────────────────────────────────────
 * Canonical implementation lives in `@/lib/share-poster` so the
 * Invite Vault WhatsApp preview can reuse the exact same renderer.
 */
import {
  renderSharePoster as renderPoster,
  hexA,
  capitalize,
  brandedLinkLabel,
} from "@/lib/share-poster";

/* ── Component ─────────────────────────────────────────────────────── */
const tile =
  "relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] shadow-depth-1 transition-[border-color,box-shadow,background-color] duration-[var(--dur-base)] ease-[var(--ease-spring)]";

export function ShareSheet({
  session,
  isHost = false,
  joinedCount = 0,
}: {
  session: SessionLite;
  isHost?: boolean;
  joinedCount?: number;
}) {
  const url = buildSessionUrl(session.id);
  const state = deriveState(session);
  const [crafting, setCrafting] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleCalendar = () => {
    const tzid =
      Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    const sport = session.sports?.name ?? "Session";
    const emoji = sportEmoji(session.sports?.name);
    // Multi-line venue: name, then each comma-separated address part on its own line
    const venueParts = [
      session.venue_name ?? null,
      ...((session.venue_address ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)),
    ].filter(Boolean) as string[];
    const venueBlock = venueParts.length
      ? venueParts.join("\n")
      : "Venue TBA";

    const skill = session.skill_level ?? session.min_skill ?? null;
    const tags = (session.tags ?? []).filter(Boolean);
    const notesLines = [
      `${emoji} ${sport} • ILWIR Sports`,
      "",
      session.description?.trim() || null,
      session.description ? "" : null,
      "📍 Venue:",
      venueBlock,
      "",
      `🕒 Timezone: ${tzid ?? "local"}`,
      skill ? `⚡ Skill: ${capitalize(skill)}` : null,
      session.photographer ? "📸 Photographer on-site" : null,
      tags.length ? `🏷  Tags: ${tags.map((t) => `#${t}`).join(" ")}` : null,
      "",
      pick(PILLARS),
      "",
      `Join the session: ${url}`,
    ].filter((l): l is string => l !== null);

    const ics = buildIcs({
      uid: session.id,
      title: `${emoji} ${session.title}`,
      description: notesLines.join("\n"),
      location: venueBlock.replace(/\n/g, ", "),
      start: new Date(session.start_at),
      end: session.end_at ? new Date(session.end_at) : null,
      url,
      tzid: tzid ?? null,
    });
    downloadIcs(
      `${session.title.replace(/\W+/g, "-").toLowerCase()}.ics`,
      ics,
    );
    toast.success("Added to calendar", {
      description: `${tzid ?? "Local"} time · reminder 1h before · venue notes included.`,
    });
  };

  /* Host and player both get Copy / WhatsApp / Calendar. */
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        buildCopyMessage(session, url, { isHost, state }),
      );
      toast.success(isHost ? "Host invite copied" : "Invitation copied", {
        description: isHost
          ? "Your hosted-session invite is ready to paste anywhere."
          : "Premium ILWIR invite ready to paste anywhere.",
      });
    } catch {
      toast.error("Couldn't copy — try again");
    }
  };

  const handleWhatsApp = async () => {
    setCrafting(true);
    try {
      const blob = await renderPoster(session, url, joinedCount);
      const file = new File([blob], `ilwir-${session.id}.png`, {
        type: "image/png",
      });
      // Prefer native share with image (mobile)
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
        share?: (data: ShareData & { files?: File[] }) => Promise<void>;
      };
      if (nav.canShare?.({ files: [file] }) && nav.share) {
        const caption = buildWhatsAppCaption(session, url, { state,
          isHost,
          posterAttached: true,
        });
        await nav.share({
          files: [file],
          text: caption,
          title: session.title,
        });
        toast.success(isHost ? "Host invite shared" : "Invite shared");
      } else {
        // Desktop fallback: download poster + open WhatsApp Web directly.
        // Avoid wa.me — on desktop it redirects to api.whatsapp.com which is
        // blocked inside many sandboxed/preview iframes (ERR_BLOCKED_BY_RESPONSE).
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = dlUrl;
        a.download = `ilwir-${session.id}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
        const caption = buildWhatsAppCaption(session, url, { state,
          isHost,
          posterAttached: true,
        });
        window.open(
          `https://web.whatsapp.com/send?text=${encodeURIComponent(caption)}`,
          "_blank",
          "noopener,noreferrer",
        );
        toast.success("Poster saved", {
          description: "Attach it in WhatsApp with the prepared caption.",
        });
      }
    } catch (e) {
      // User cancelled the native share sheet — close overlay silently, no fallback.
      const isAbort =
        e instanceof DOMException && (e.name === "AbortError" || e.name === "NotAllowedError");
      if (isAbort) {
        setCrafting(false);
        return;
      }
      console.error("[share.poster]", e);
      // Last resort: text-only caption (no poster) — still opens WhatsApp.
      const caption = buildWhatsAppCaption(session, url, { state,
        isHost,
        posterAttached: false,
      });
      const desktop = typeof navigator !== "undefined" &&
        !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
      const waUrl = desktop
        ? `https://web.whatsapp.com/send?text=${encodeURIComponent(caption)}`
        : `https://wa.me/?text=${encodeURIComponent(caption)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
      toast.message("Opened WhatsApp", {
        description: "Couldn't render poster — caption ready to send.",
      });
    } finally {
      // Always tear down the crafting overlay immediately, success or failure.
      setCrafting(false);
    }
  };

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <motion.button
          whileTap={tap}
          transition={transitions.spring}
          onClick={handleCopy}
          className={`${tile} text-mist hover:text-pearl hover:border-[var(--hairline-strong)]`}
        >
          <Copy className="h-4 w-4" /> Copy
        </motion.button>
        <motion.button
          whileTap={tap}
          transition={transitions.spring}
          onClick={handleWhatsApp}
          disabled={crafting}
          className={`${tile} text-emerald-glow hover:border-[var(--border-active-emerald)] hover:glow-emerald-sm disabled:opacity-80`}
        >
          {crafting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Share2 className="h-4 w-4" />
          )}
          WhatsApp
        </motion.button>
        <motion.button
          whileTap={tap}
          transition={transitions.spring}
          onClick={handleCalendar}
          className={`${tile} text-gold hover:border-[var(--border-active-gold)] hover:glow-gold-sm`}
        >
          <Calendar className="h-4 w-4" /> Calendar
        </motion.button>
      </div>

      {/* Preview tester — inspect Copy text, WhatsApp caption, and the poster */}
      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        className="mt-2 inline-flex items-center gap-1.5 self-start rounded-full border border-[var(--hairline-soft)] bg-card/60 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-mist transition-colors hover:text-pearl hover:border-[var(--hairline-strong)]"
      >
        <Eye className="h-3 w-3" /> Preview share
        <span className="ml-1 rounded-full border border-emerald/40 bg-emerald/10 px-1.5 py-0.5 text-[9px] tracking-wider text-emerald">
          {state.toUpperCase()}
        </span>
      </button>

      <SharePreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        session={session}
        url={url}
        isHost={isHost}
        joinedCount={joinedCount}
        state={state}
      />

      {/* Cinematic "crafting" overlay */}
      <AnimatePresence>
        {crafting && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[80] grid place-items-center bg-background/85 backdrop-blur-xl"
            role="status"
            aria-live="polite"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 0.84, 0.32, 1] }}
              className="relative w-[88%] max-w-sm overflow-hidden rounded-3xl border border-[var(--border-active-emerald)] bg-card/80 px-6 py-7 text-center shadow-depth-3"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 -z-10"
                style={{
                  background:
                    "radial-gradient(60% 80% at 50% 0%, color-mix(in oklab, var(--emerald-glow) 32%, transparent), transparent 70%)",
                }}
              />
              {/* luxury sweeping shimmer */}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2"
                style={{
                  background:
                    "linear-gradient(115deg, transparent 35%, color-mix(in oklab, var(--emerald-glow) 28%, transparent) 50%, transparent 65%)",
                  filter: "blur(2px)",
                }}
                animate={{ x: ["0%", "260%"] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: [0.45, 0, 0.2, 1] }}
              />
              {/* gold hairline shimmer (rarer) */}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-[30%]"
                style={{
                  background:
                    "linear-gradient(115deg, transparent 40%, rgba(212,175,55,0.18) 50%, transparent 60%)",
                }}
                animate={{ x: ["0%", "320%"] }}
                transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
              />
              <motion.div
                className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald/15 text-emerald"
                animate={{
                  boxShadow: [
                    "0 0 0 0 rgba(52,211,153,0.0)",
                    "0 0 32px 6px rgba(52,211,153,0.55)",
                    "0 0 0 0 rgba(52,211,153,0.0)",
                  ],
                  scale: [1, 1.04, 1],
                }}
                transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              >
                <Sparkles className="h-6 w-6" />
              </motion.div>
              <p className="mt-4 text-[15px] font-bold tracking-tight text-pearl">
                Crafting your session invite…
              </p>
              <p className="mt-1 text-[11.5px] text-mist">
                Stadium lighting · emerald glow · gold accents
              </p>
              <div className="mx-auto mt-4 h-[3px] w-40 overflow-hidden rounded-full bg-white/5">
                <motion.div
                  className="h-full w-1/3 rounded-full"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent, #34D399, transparent)",
                  }}
                  animate={{ x: ["-100%", "320%"] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/* ── Share Preview Dialog ─────────────────────────────────────────────
 * Premium luxury invitation composer — cinematic banner, structured
 * metadata cards, branded link chip, tabbed share channels, rotating
 * CTA, and a true poster preview. Built to feel like an elite event
 * invitation, not a developer modal. */

type ShareChannel = "whatsapp" | "instagram" | "link" | "poster";

const CTA_ROTATION = [
  "Train with intention.",
  "Lead with ikhlas.",
  "Built for the Muslim athlete.",
  "No ego. Just ILWIR.",
  "Brotherhood through sport.",
];

const STATE_COPY: Record<SessionState, { label: string; tone: string; dot: string }> = {
  upcoming: {
    label: "UPCOMING",
    tone: "border-emerald/40 bg-emerald/10 text-emerald",
    dot: "bg-emerald",
  },
  live: {
    label: "LIVE NOW",
    tone: "border-rose-400/50 bg-rose-500/15 text-rose-200",
    dot: "bg-rose-400 animate-pulse",
  },
  completed: {
    label: "COMPLETED",
    tone: "border-mist/30 bg-mist/10 text-mist",
    dot: "bg-mist",
  },
};

function brandedLinkLabel(url: string, title: string): string {
  try {
    new URL(url);
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 28) || "session";
    return `ilwir.app/${slug}`;
  } catch {
    return url;
  }
}

function SharePreviewDialog({
  open,
  onOpenChange,
  session,
  url,
  isHost,
  joinedCount,
  state,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  session: SessionLite;
  url: string;
  isHost: boolean;
  joinedCount: number;
  state: SessionState;
}) {
  const [previewState, setPreviewState] = useState<SessionState>(state);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [copied, setCopied] = useState<"link" | "wa" | "copy" | null>(null);
  const [channel, setChannel] = useState<ShareChannel>("whatsapp");
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (open) setPreviewState(state);
  }, [open, state]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRendering(true);
    setPosterUrl(null);
    renderPoster(session, url, joinedCount)
      .then((blob) => {
        if (cancelled) return;
        blobRef.current = blob;
        const u = URL.createObjectURL(blob);
        setPosterUrl(u);
      })
      .catch((e) => {
        console.error("[preview.poster]", e);
      })
      .finally(() => !cancelled && setRendering(false));
    return () => {
      cancelled = true;
      if (posterUrl) URL.revokeObjectURL(posterUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.id, joinedCount]);

  const palette = sportPalette(session.sports?.name);
  const emoji = sportEmoji(session.sports?.name);
  const when = fmtWhen(session.start_at);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const sport = session.sports?.name ?? "Session";
  const skill = session.skill_level ?? session.min_skill ?? null;
  const capacity = session.capacity ?? 0;
  const slotsLeft = capacity > 0 ? Math.max(0, capacity - joinedCount) : null;
  const stateInfo = STATE_COPY[previewState];

  const rotatingCta = useMemo(() => {
    const seed = (session.id ?? "").split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return CTA_ROTATION[seed % CTA_ROTATION.length];
  }, [session.id]);

  const copyText = useMemo(
    () => buildCopyMessage(session, url, { isHost, state: previewState }),
    [session, url, isHost, previewState],
  );
  const waCaption = useMemo(
    () =>
      buildWhatsAppCaption(session, url, {
        isHost,
        posterAttached: !!posterUrl,
        state: previewState,
      }),
    [session, url, isHost, posterUrl, previewState],
  );

  const brandedLink = brandedLinkLabel(url, session.title);

  const handleCopy = async (kind: "link" | "wa" | "copy", text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1500);
    } catch {
      toast.error("Couldn't copy");
    }
  };

  const downloadPoster = () => {
    if (!blobRef.current) return;
    const u = URL.createObjectURL(blobRef.current);
    const a = document.createElement("a");
    a.href = u;
    a.download = `ilwir-${session.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
    toast.success("Poster saved");
  };

  const states: SessionState[] = ["upcoming", "live", "completed"];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl border border-emerald/25 bg-gradient-to-b from-[#03110b] via-[#050807] to-[#020403] p-0 shadow-[0_30px_80px_-20px_rgba(16,185,129,0.35)]"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Share preview — {session.title}</DialogTitle>
          <DialogDescription>
            Premium share composer with WhatsApp, Instagram, link, and poster channels.
          </DialogDescription>
        </DialogHeader>

        {/* Sticky cinematic header */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 0.84, 0.32, 1] }}
          className="relative shrink-0 overflow-hidden rounded-t-3xl border-b border-emerald/15 px-5 pb-4 pt-5 sm:px-7 sm:pt-6"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              background: `radial-gradient(120% 80% at 50% 0%, ${hexA(palette.glow, 0.32)}, transparent 65%), radial-gradient(60% 60% at 100% 100%, rgba(212,175,55,0.12), transparent 70%)`,
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-px"
            style={{
              background: `linear-gradient(90deg, transparent, ${palette.accent}, transparent)`,
            }}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] ${stateInfo.tone}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${stateInfo.dot}`} />
              {stateInfo.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-pearl/15 bg-pearl/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-pearl/85">
              {emoji} {sport}
            </span>
            {skill && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
                <Zap className="h-3 w-3" /> {capitalize(skill)}
              </span>
            )}
            {isHost && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald/30 bg-emerald/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald">
                <ShieldCheck className="h-3 w-3" /> Host
              </span>
            )}
          </div>

          <h2 className="mt-3 break-words font-display text-[22px] font-black leading-[1.1] tracking-tight text-pearl sm:text-[28px]">
            {session.title}
          </h2>
          <p className="mt-1 text-[11.5px] italic leading-snug text-pearl/65">
            "{rotatingCta}"
          </p>
        </motion.section>

        {/* Scrollable body */}
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]"
          style={{ scrollbarGutter: "stable" }}
        >
          {/* State selector */}
          <section className="flex items-center justify-between gap-2 px-5 pt-4 sm:px-7">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-mist/70">
              Preview as
            </span>
            <div className="flex flex-wrap gap-1 rounded-full border border-pearl/10 bg-black/30 p-1 backdrop-blur">
              {states.map((s) => (
                <button
                  key={s}
                  onClick={() => setPreviewState(s)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] transition-all ${
                    previewState === s
                      ? "bg-emerald/20 text-emerald shadow-[0_0_12px_-2px_rgba(52,211,153,0.5)]"
                      : "text-mist/70 hover:text-pearl"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </section>

          {/* Stat grid */}
          <section className="grid grid-cols-2 gap-2 px-5 pt-4 sm:grid-cols-4 sm:px-7">
            <StatTile icon={<MapPin className="h-3.5 w-3.5" />} label="Venue" value={venue} palette={palette} />
            <StatTile icon={<Clock className="h-3.5 w-3.5" />} label="Time" value={`${when.day} • ${when.time}`} palette={palette} />
            <StatTile
              icon={<Users className="h-3.5 w-3.5" />}
              label="Joined"
              value={capacity > 0 ? `${joinedCount}/${capacity}` : `${joinedCount} in`}
              sub={slotsLeft != null && slotsLeft > 0 ? `${slotsLeft} spots left` : capacity > 0 ? "Full" : "Open"}
              palette={palette}
            />
            <StatTile
              icon={<Sparkles className="h-3.5 w-3.5" />}
              label="Pillars"
              value="ILWIR Built"
              sub="Iman · Workrate · Ikhlas"
              palette={palette}
            />
          </section>

          {/* Branded link chip */}
          <section className="px-5 pt-4 sm:px-7">
            <button
              type="button"
              onClick={() => handleCopy("link", url, "Link")}
              className="group flex w-full items-center gap-3 rounded-2xl border border-emerald/25 bg-gradient-to-r from-emerald/[0.08] to-emerald/[0.03] px-3.5 py-3 text-left transition-all hover:border-emerald/40"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-emerald/30 bg-emerald/15 text-emerald">
                <Link2 className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9.5px] font-bold uppercase tracking-[0.22em] text-emerald/80">
                  Verified ILWIR link
                </span>
                <span className="block truncate font-mono text-[12.5px] font-semibold text-pearl">
                  {brandedLink}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald/30 bg-emerald/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald">
                {copied === "link" ? (
                  <>
                    <Check className="h-3 w-3" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </span>
            </button>
          </section>

          {/* Channel tabs */}
          <section className="px-5 pt-4 sm:px-7">
            <div className="flex gap-1 overflow-x-auto rounded-2xl border border-pearl/10 bg-black/40 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <ChannelTab id="whatsapp" active={channel} setActive={setChannel} icon={<MessageCircle className="h-3.5 w-3.5" />} label="WhatsApp" />
              <ChannelTab id="instagram" active={channel} setActive={setChannel} icon={<Instagram className="h-3.5 w-3.5" />} label="Story" />
              <ChannelTab id="link" active={channel} setActive={setChannel} icon={<Copy className="h-3.5 w-3.5" />} label="Copy" />
              <ChannelTab id="poster" active={channel} setActive={setChannel} icon={<ImageIcon className="h-3.5 w-3.5" />} label="Poster" />
            </div>
          </section>

          {/* Channel content */}
          <section className="px-5 pb-6 pt-4 sm:px-7">
            <AnimatePresence mode="wait">
              {channel === "whatsapp" && (
                <motion.div
                  key="wa"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <FormattedPreviewCard
                    text={waCaption}
                    badge={posterUrl ? "🎨 Poster attached" : rendering ? "Rendering poster…" : "Text only"}
                    badgeTone={posterUrl ? "emerald" : "mist"}
                    onCopy={() => handleCopy("wa", waCaption, "Caption")}
                    copied={copied === "wa"}
                    palette={palette}
                  />
                </motion.div>
              )}
              {channel === "instagram" && (
                <motion.div
                  key="ig"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <FormattedPreviewCard
                    text={waCaption}
                    badge="Story-ready · 9:16 poster + caption"
                    badgeTone="gold"
                    onCopy={() => handleCopy("wa", waCaption, "Caption")}
                    copied={copied === "wa"}
                    palette={palette}
                  />
                </motion.div>
              )}
              {channel === "link" && (
                <motion.div
                  key="copy"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <FormattedPreviewCard
                    text={copyText}
                    badge="Full formatted message"
                    badgeTone="emerald"
                    onCopy={() => handleCopy("copy", copyText, "Message")}
                    copied={copied === "copy"}
                    palette={palette}
                  />
                </motion.div>
              )}
              {channel === "poster" && (
                <motion.div
                  key="poster"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="relative grid place-items-center overflow-hidden rounded-2xl border border-emerald/20 bg-gradient-to-br from-black via-[#03110b] to-black p-3 sm:p-4">
                    {rendering && (
                      <div className="flex flex-col items-center gap-2 py-12 text-mist">
                        <Loader2 className="h-5 w-5 animate-spin text-emerald" />
                        <span className="text-[11px] font-semibold uppercase tracking-[0.22em]">
                          Crafting poster…
                        </span>
                      </div>
                    )}
                    {posterUrl && !rendering && (
                      <motion.img
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.35 }}
                        src={posterUrl}
                        alt="Session poster preview"
                        className="h-auto max-h-[48vh] w-full max-w-[320px] rounded-xl object-contain shadow-[0_20px_50px_-10px_rgba(16,185,129,0.4)]"
                      />
                    )}
                    {!posterUrl && !rendering && (
                      <div className="py-12 text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-mist">
                        Poster unavailable — text fallback ready
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Sticky footer with primary action + safe-area inset */}
        <footer
          className="shrink-0 border-t border-emerald/15 bg-gradient-to-b from-black/40 to-[#020403] px-5 pt-3 sm:px-7"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)" }}
        >
          {channel === "poster" && posterUrl && (
            <button
              onClick={downloadPoster}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-full border border-gold/40 bg-gradient-to-r from-gold/15 to-gold/5 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-gold shadow-[0_8px_24px_-8px_rgba(212,175,55,0.5)] transition-colors hover:bg-gold/15"
            >
              <Download className="h-3.5 w-3.5" /> Save Poster .png
            </button>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.28em] text-emerald/80">
                ILWIR Sports · Little Egypt Shop
              </p>
              <p className="mt-0.5 truncate text-[11px] italic text-pearl/70">
                Sessions built for the Muslim athlete.
              </p>
            </div>
            <Sparkles className="h-4 w-4 shrink-0 text-gold" />
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function StatTile({
  icon,
  label,
  value,
  sub,
  palette,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  palette: Palette;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-pearl/10 bg-gradient-to-br from-white/[0.03] to-white/[0.01] px-3 py-2.5 backdrop-blur">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full opacity-30 blur-2xl"
        style={{ background: palette.accent }}
      />
      <div className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.2em] text-emerald/85">
        <span className="text-emerald">{icon}</span>
        {label}
      </div>
      <div className="mt-1 truncate text-[12.5px] font-semibold text-pearl">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[10px] text-mist/80">{sub}</div>}
    </div>
  );
}

function ChannelTab({
  id,
  active,
  setActive,
  icon,
  label,
}: {
  id: ShareChannel;
  active: ShareChannel;
  setActive: (c: ShareChannel) => void;
  icon: React.ReactNode;
  label: string;
}) {
  const isActive = active === id;
  return (
    <button
      onClick={() => setActive(id)}
      className={`relative flex min-w-[78px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.16em] transition-all ${
        isActive
          ? "bg-gradient-to-b from-emerald/25 to-emerald/10 text-emerald shadow-[inset_0_0_0_1px_rgba(52,211,153,0.35)]"
          : "text-mist/70 hover:text-pearl"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function FormattedPreviewCard({
  text,
  badge,
  badgeTone,
  onCopy,
  copied,
  palette,
}: {
  text: string;
  badge: string;
  badgeTone: "emerald" | "gold" | "mist";
  onCopy: () => void;
  copied: boolean;
  palette: Palette;
}) {
  const toneClass =
    badgeTone === "emerald"
      ? "border-emerald/30 bg-emerald/10 text-emerald"
      : badgeTone === "gold"
        ? "border-gold/30 bg-gold/10 text-gold"
        : "border-mist/25 bg-mist/10 text-mist";
  return (
    <div className="overflow-hidden rounded-2xl border border-pearl/10 bg-gradient-to-br from-white/[0.03] to-transparent">
      <div className="flex items-center justify-between gap-2 border-b border-pearl/10 px-3.5 py-2.5">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.22em] ${toneClass}`}
        >
          {badge}
        </span>
        <button
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald/30 bg-emerald/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald transition-colors hover:bg-emerald/15"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" /> Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> Copy
            </>
          )}
        </button>
      </div>
      <div
        className="max-h-72 overflow-y-auto px-4 py-3.5"
        style={{
          background: `linear-gradient(180deg, transparent, ${hexA(palette.accent, 0.04)})`,
        }}
      >
        <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed text-pearl/90">
          {text}
        </pre>
      </div>
    </div>
  );
}
