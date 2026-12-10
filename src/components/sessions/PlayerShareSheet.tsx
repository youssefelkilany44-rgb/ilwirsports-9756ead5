/**
 * PlayerShareSheet — the player's share experience (separate from host).
 *
 * Auto-detects mood from session state + spots, lets the player switch mood,
 * fetches an AI caption (template fallback), renders a premium 1080×1920
 * vertical poster, and writes a share row with a unique referral token
 * which is baked into the deep link.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { motion } from "framer-motion";
import { Share2, Download, Copy, Check, Loader2, Users, Flame, Trophy, Zap, Heart } from "lucide-react";
import QRCode from "qrcode";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";
import {
  buildDeterministicShareCaption,
  generatePlayerShareCaption,
  recordPlayerShare,
  getCommunityBuilderStats,
  type PlayerShareMood,
  type PlayerShareChannel,
} from "@/lib/player-share.functions";
import { getSessionShareInvite } from "@/lib/sessions.functions";
import { trackShareEvent } from "@/lib/share-analytics";
import { openWhatsAppShare } from "@/lib/external-open";
import { buildSessionShareUrl } from "@/lib/routes";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n, translate, getInitialLocale } from "@/lib/i18n";

type SessionLite = {
  id: string;
  /** Premium vanity slug — preferred for shareable URLs. */
  slug?: string | null;
  title: string;
  venue_name?: string | null;
  venue_address?: string | null;
  start_at: string;
  end_at?: string | null;
  status?: string | null;
  capacity?: number | null;
  /** Visibility drives canonical URL shape (public → join, else invite). */
  visibility?: "public" | "private" | "club" | "unlisted" | null;
  /** Short signed invite code for non-public sessions. */
  inviteCode?: string | null;
  sports?: { name?: string | null } | null;
  host?: { display_name?: string | null; username?: string | null } | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  session: SessionLite;
  joinedCount: number | null;
  player: { id: string; displayName?: string | null; avatarUrl?: string | null };
  /** When true (post-session w/ MVP), default to mvp_completed mood. */
  isMvp?: boolean;
};

const MOOD_META: Record<
  PlayerShareMood,
  { labelKey: string; icon: typeof Flame; toneKey: string; sublineKey: string }
> = {
  joined: { labelKey: "sd.mood.joined.label", icon: Heart, toneKey: "sd.mood.joined.tone", sublineKey: "sd.mood.joined.subline" },
  squad_needed: {
    labelKey: "sd.mood.squad.label",
    icon: Users,
    toneKey: "sd.mood.squad.tone",
    sublineKey: "sd.mood.squad.subline",
  },
  last_spots: {
    labelKey: "sd.mood.last.label",
    icon: Zap,
    toneKey: "sd.mood.last.tone",
    sublineKey: "sd.mood.last.subline",
  },
  live: { labelKey: "sd.mood.live.label", icon: Flame, toneKey: "sd.mood.live.tone", sublineKey: "sd.mood.live.subline" },
  mvp_completed: {
    labelKey: "sd.mood.mvp.label",
    icon: Trophy,
    toneKey: "sd.mood.mvp.tone",
    sublineKey: "sd.mood.mvp.subline",
  },
};

const PILLARS = ["Iman", "Leadership", "Workrate", "Ikhlas", "Respect"];

function deriveMood(session: SessionLite, joinedCount: number | null, isMvp?: boolean): PlayerShareMood {
  if (isMvp) return "mvp_completed";
  const now = Date.now();
  const start = new Date(session.start_at).getTime();
  const end = session.end_at ? new Date(session.end_at).getTime() : start + 2 * 60 * 60 * 1000;
  if (now >= start && now <= end) return "live";
  if (now > end || session.status === "completed") return "mvp_completed";
  const cap = session.capacity ?? 0;
  if (joinedCount === null) return "joined";
  const left = Math.max(0, cap - joinedCount);
  if (cap > 0 && left > 0 && left <= 3) return "last_spots";
  if (cap > 0 && joinedCount < cap / 2) return "squad_needed";
  return "joined";
}

function fmtWhen(iso: string) {
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase(),
    date: d.toLocaleDateString(undefined, { day: "numeric", month: "short" }),
    time: d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true }),
  };
}

function buildDeepLink(session: SessionLite, token: string) {
  // Premium canonical share URL with a `?r=<token>` referral attribution
  // tail. Visibility drives shape — public sessions ship `/join/<slug>`,
  // gated sessions ship `/invite/<CODE>`. NEVER uses window.location.origin
  // or `?invite=` query strings.
  const base = buildSessionShareUrl({
    id: session.id,
    slug: session.slug ?? null,
    visibility: session.visibility ?? null,
    inviteCode: session.inviteCode ?? null,
  });
  return `${base}?r=${encodeURIComponent(token)}`;
}

function sportEmoji(sport: string | null | undefined) {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("basket")) return "🏀";
  if (s.includes("badmin")) return "🏸";
  if (s.includes("futsal") || s.includes("foot")) return "⚽";
  if (s.includes("tennis")) return "🎾";
  if (s.includes("volley")) return "🏐";
  return "🏟️";
}

export function PlayerShareSheet({ open, onClose, session, joinedCount, player, isMvp }: Props) {
  const { t } = useI18n();
  const autoMood = useMemo(
    () => deriveMood(session, joinedCount, isMvp),
    [session, joinedCount, isMvp],
  );
  const [mood, setMood] = useState<PlayerShareMood>(autoMood);
  useEffect(() => {
    if (open) {
      setMood(autoMood);
      trackShareEvent("share_opened", {
        source: "player",
        sessionId: session.id,
        mood: autoMood,
      });
    }
  }, [open, autoMood, session.id]);
  useEffect(() => {
    if (open) {
      trackShareEvent("share_mood_changed", { source: "player", sessionId: session.id, mood });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood]);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null);
  const [rendering, setRendering] = useState(false);
  const [copied, setCopied] = useState(false);
  const tokenRef = useRef<string | null>(null);

  const captionFn = useServerFn(generatePlayerShareCaption);
  const recordFn = useServerFn(recordPlayerShare);
  const statsFn = useServerFn(getCommunityBuilderStats);
  const ensureInviteFn = useServerFn(getSessionShareInvite);

  const capacity = session.capacity ?? 0;
  const spotsLeft = joinedCount === null ? null : Math.max(0, capacity - joinedCount);

  // Gated sessions (private / club / unlisted) require an invite TOKEN
  // in the canonical `/invite/<TOKEN>` URL. Fetch (or, for the host,
  // mint) it server-side so we never fall back to `/sessions/<uuid>`.
  const isGated = session.visibility != null && session.visibility !== "public";
  const inviteQ = useQuery({
    enabled: open && isGated,
    queryKey: ["share-invite-token", session.id],
    queryFn: () => ensureInviteFn({ data: { session_id: session.id } }),
    staleTime: 60 * 60 * 1000,
  });
  const resolvedInviteCode = session.inviteCode ?? inviteQ.data?.token ?? null;

  // Zero-AI-credit deterministic caption by default (instant, 0 network calls on open/mood switch).
  const [aiPolishedByMood, setAiPolishedByMood] = useState<Partial<Record<PlayerShareMood, string>>>({});
  const deterministicLine = useMemo(
    () =>
      buildDeterministicShareCaption({
        sessionId: session.id,
        mood,
        sport: session.sports?.name ?? null,
        spotsLeft,
      }),
    [session.id, mood, session.sports?.name, spotsLeft],
  );
  const captionQ = {
    data: {
      line: aiPolishedByMood[mood] ?? deterministicLine,
      source: (aiPolishedByMood[mood] ? "ai" : "template") as "ai" | "template",
    },
    isLoading: false,
  };
  void captionFn;
  void setAiPolishedByMood;
  const fallbackLink = useMemo(
    () =>
      buildSessionShareUrl({
        id: session.id,
        slug: session.slug ?? null,
        visibility: session.visibility ?? null,
        inviteCode: resolvedInviteCode,
      }),
    [session.id, session.slug, session.visibility, resolvedInviteCode],
  );

  // Enrich `session` with the resolved invite code so every downstream
  // URL builder (deep link, poster QR, WhatsApp body) emits the canonical
  // `/invite/<TOKEN>` shape for gated sessions.
  const sessionWithInvite = useMemo<SessionLite>(
    () => ({ ...session, inviteCode: resolvedInviteCode }),
    [session, resolvedInviteCode],
  );

  const whatsappText = useMemo(() => {
    const link = tokenRef.current
      ? buildDeepLink(sessionWithInvite, tokenRef.current)
      : fallbackLink;
    return `${captionQ.data?.line ?? t(MOOD_META[mood].sublineKey)}\n${link}`;
  }, [captionQ.data?.line, fallbackLink, mood, sessionWithInvite]);

  // Builder stats
  const statsQ = useQuery({
    enabled: open,
    queryKey: ["community-builder-stats", player.id],
    queryFn: () => statsFn(),
    staleTime: 30_000,
  });

  // Record share (idempotent per channel click — we recreate token per channel
  // so referrals are attributable per surface).
  const shareMut = useMutation({
    mutationFn: async (channel: PlayerShareChannel) => {
      const res = await recordFn({
        data: {
          sessionId: session.id,
          mood,
          channel,
          caption: captionQ.data?.line ?? null,
          captionSource: captionQ.data?.source ?? "template",
        },
      });
      tokenRef.current = res.token;
      trackShareEvent("share_clicked", {
        source: "player",
        sessionId: session.id,
        mood,
        channel,
        captionSource: captionQ.data?.source ?? null,
      });
      return res;
    },
  });

  // Render poster whenever mood/caption changes
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRendering(true);
    (async () => {
      const t0 = performance.now();
      const blob = await renderPoster({
        session,
        mood,
        caption: captionQ.data?.line ?? t(MOOD_META[mood].sublineKey),
        playerName: player.displayName ?? "Brother",
        avatarUrl: player.avatarUrl ?? null,
        joinedCount,
        spotsLeft,
        capacity,
        deepLink: tokenRef.current
          ? buildDeepLink(sessionWithInvite, tokenRef.current)
          : fallbackLink,
      });
      if (cancelled) return;
      setPosterBlob(blob);
      const u = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return u;
      });
      setRendering(false);
      trackShareEvent("poster_generated", {
        source: "player",
        sessionId: session.id,
        mood,
        durationMs: Math.round(performance.now() - t0),
        captionSource: captionQ.data?.source ?? null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [open, mood, captionQ.data?.line, session, player, joinedCount, spotsLeft, capacity]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  async function handleDownload() {
    if (!posterBlob) return;
    const res = await shareMut.mutateAsync("download");
    const u = URL.createObjectURL(posterBlob);
    const a = document.createElement("a");
    a.href = u;
    a.download = `ilwir-${mood}-${res.token.slice(0, 6)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
    toast.success(t("sd.share.posterSaved"));
  }

  async function handleCopy() {
    const res = await shareMut.mutateAsync("copy");
    const link = buildDeepLink(sessionWithInvite, res.token);
    const body = [
      `${t(MOOD_META[mood].labelKey)} · ${session.title}`,
      captionQ.data?.line ?? t(MOOD_META[mood].sublineKey),
      "",
      `Iman · Leadership · Workrate · Ikhlas · Respect`,
      "",
      `${t("sd.share.pullUp")}: ${link}`,
      `ILWIR — ${t("sd.share.tagline")}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      toast.success(t("sd.share.copied"));
      setTimeout(() => setCopied(false), 1400);
    } catch {
      toast.error(t("sd.share.copyFailed"));
    }
  }

  async function handleWhatsApp() {
    try {
      const res = await shareMut.mutateAsync("whatsapp");
      const trackedLink = buildDeepLink(sessionWithInvite, res.token);
      const caption = `${captionQ.data?.line ?? t(MOOD_META[mood].sublineKey)}\n${trackedLink}`;
      const blob =
        posterBlob ??
        (await renderPoster({
          session,
          mood,
          caption: captionQ.data?.line ?? t(MOOD_META[mood].sublineKey),
          playerName: player.displayName ?? "Player",
          avatarUrl: player.avatarUrl ?? null,
          joinedCount,
          spotsLeft,
          capacity,
          deepLink: trackedLink,
        }));
      if (!posterBlob && blob) setPosterBlob(blob);

      // Copy caption to clipboard first so iOS/desktop users always have the invite text ready.
      try {
        await navigator.clipboard.writeText(caption);
      } catch {
        /* ignore clipboard denial */
      }

      if (blob && typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const file = new File([blob], `ilwir-${mood}.png`, { type: "image/png" });
        const canShareFiles =
          typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
        if (canShareFiles) {
          const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent);
          try {
            // On iOS Safari, omitting `text` when sharing `files` prevents Safari from dropping the PNG.
            await navigator.share(
              isIOS ? { files: [file] } : { title: session.title, text: caption, files: [file] },
            );
            if (isIOS) toast.success("Poster ready — caption copied to paste in WhatsApp");
            return;
          } catch {
            /* user cancelled or fell back */
          }
        }
      }

      // Desktop / fallback: download PNG poster directly + open WhatsApp with caption copied.
      if (blob) {
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = dlUrl;
        a.download = `ilwir-${mood}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(dlUrl), 10_000);
        toast.success("Poster downloaded & caption copied — attach it in WhatsApp");
      } else {
        openWhatsAppShare(caption, { context: "player_share_sheet", title: session.title });
      }
    } catch (e) {
      console.error("[player.whatsapp]", e);
      openWhatsAppShare(whatsappText, { context: "player_share_sheet", title: session.title });
    }
  }

  async function handleNative() {
    const res = await shareMut.mutateAsync("native");
    const link = buildDeepLink(sessionWithInvite, res.token);
    const text = captionQ.data?.line ?? t(MOOD_META[mood].sublineKey);
    if (navigator.share && posterBlob) {
      try {
        const file = new File([posterBlob], `ilwir-${mood}.png`, { type: "image/png" });
        await navigator.share({ title: session.title, text: `${text}\n${link}`, files: [file] });
        return;
      } catch {
        /* user cancelled — fall through */
      }
    }
    await navigator.clipboard.writeText(`${text}\n${link}`);
    toast.success("Link copied");
  }

  const meta = MOOD_META[mood];
  const Icon = meta.icon;

  return (
    <PremiumSheet
      open={open}
      onClose={onClose}
      tone="emerald"
      eyebrow={
        <>
          <DiamondIcon className="h-3 w-3" /> Player Share
        </>
      }
      title={t("sd.share.title")}
      className="max-w-md"
    >
      {/* Builder level chip */}
      <div className="mb-3 flex items-center justify-between rounded-full border border-gold/30 bg-gradient-to-r from-emerald-core/10 to-gold/10 px-3 py-1.5">
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
          <Trophy className="h-3 w-3" />
          Community Builder Lv.{statsQ.data?.level ?? 1}
        </span>
        <span className="text-[10px] text-mist">
          {statsQ.data?.referrals ?? 0} joined · {statsQ.data?.shares ?? 0} shares
        </span>
      </div>

      {/* Mood selector — premium chips */}
      <div className="mb-3 -mx-2 flex gap-1.5 overflow-x-auto px-2 pb-1 scrollbar-none">
        {(Object.keys(MOOD_META) as PlayerShareMood[]).map((m) => {
          const M = MOOD_META[m];
          const Mi = M.icon;
          const active = mood === m;
          const lastSpotsBlocked = m === "last_spots" && (spotsLeft === null || spotsLeft > 5);
          return (
            <button
              key={m}
              type="button"
              disabled={lastSpotsBlocked}
              title={lastSpotsBlocked ? "Available when 5 or fewer spots remain" : undefined}
              onClick={() => !lastSpotsBlocked && setMood(m)}
              className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] transition ${
                active
                  ? "border-emerald-glow bg-emerald-core/20 text-emerald-glow shadow-[0_0_18px_-4px_rgba(16,185,129,0.65)]"
                  : lastSpotsBlocked
                    ? "border-border/40 text-mist/40 cursor-not-allowed"
                    : "border-border text-mist hover:text-pearl"
              }`}
            >
              <Mi className="h-3 w-3" />
              {t(M.labelKey)}
              {m === autoMood && !active && (
                <span className="ml-0.5 rounded-full bg-gold/20 px-1 text-[8px] text-gold">
                  AUTO
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Poster preview — 9:16, capped height */}
      <div className="relative mx-auto aspect-[9/16] w-full max-w-[280px] overflow-hidden rounded-2xl border border-emerald-core/40 bg-black shadow-[0_0_50px_-12px_rgba(16,185,129,0.55)]">
        {rendering && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-black/60 backdrop-blur-sm">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
          </div>
        )}
        {previewUrl ? (
          <img src={previewUrl} alt="Share poster" className="h-full w-full object-cover" />
        ) : null}
        {/* Mood ribbon */}
        <div className="absolute left-2 top-2 flex items-center gap-1 rounded-full border border-gold/50 bg-black/60 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.22em] text-gold backdrop-blur-sm">
          <Icon className="h-3 w-3" />
          {t(meta.toneKey)}
        </div>
      </div>

      {/* Caption line */}
      <div className="mt-3 rounded-xl border border-border/60 bg-black/30 p-2.5">
        <p className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
          {captionQ.data?.source === "ai" ? (
            <>
              <DiamondIcon className="h-3 w-3" /> AI line
            </>
          ) : captionQ.isLoading ? (
            <>
              <Loader2 className="h-3 w-3 animate-spin" /> Generating
            </>
          ) : (
            "Movement line"
          )}
        </p>
        <p className="mt-0.5 text-sm font-semibold text-pearl">
          {captionQ.data?.line ?? t(meta.sublineKey)}
        </p>
      </div>

      {/* Five pillars row */}
      <div className="mt-3 flex flex-wrap gap-1">
        {PILLARS.map((p) => (
          <span
            key={p}
            className="rounded-full border border-gold/25 bg-gold/5 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-gold/90"
          >
            {p}
          </span>
        ))}
      </div>

      {/* Actions */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <button
          onClick={handleCopy}
          className="flex h-10 items-center justify-center gap-1 rounded-full border border-border text-[11px] font-bold uppercase tracking-[0.18em] text-pearl hover:border-emerald-core/40 hover:text-emerald-glow"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          Copy
        </button>
        <button
          onClick={handleDownload}
          disabled={!posterBlob}
          className="flex h-10 items-center justify-center gap-1 rounded-full border border-gold/50 text-[11px] font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/10 disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          Save
        </button>
        <button
          onClick={handleNative}
          className="flex h-10 items-center justify-center gap-1 rounded-full border border-emerald-core/50 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow hover:bg-emerald-core/10"
        >
          <Share2 className="h-3.5 w-3.5" />
          Share
        </button>
      </div>

      <motion.button
        whileTap={{ scale: 0.96 }}
        onClick={() => void handleWhatsApp()}
        data-testid="player-share-whatsapp-btn"
        className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#25D366]/60 bg-gradient-to-r from-[#25D366]/25 to-emerald-core/20 text-[12px] font-black uppercase tracking-[0.22em] text-[#7CE7A3] shadow-[0_0_24px_-6px_rgba(37,211,102,0.7)] active:shadow-[0_0_34px_-4px_rgba(37,211,102,0.9)]"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.35.14 11.92c0 2.1.55 4.15 1.6 5.96L0 24l6.29-1.65a11.88 11.88 0 0 0 5.77 1.47h.01c6.57 0 11.92-5.35 11.92-11.92 0-3.18-1.24-6.18-3.47-8.42ZM12.07 21.8h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.73.98 1-3.64-.24-.37a9.86 9.86 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.91-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7.01c0 5.46-4.45 9.87-9.91 9.87Zm5.44-7.43c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.22 3.08.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.3.17-1.42-.07-.12-.27-.2-.57-.35Z" />
        </svg>
        {t("sd.share.whatsapp")}
      </motion.button>

      <p className="mt-2 text-center text-[10px] uppercase tracking-[0.22em] text-mist">
        {t("sd.share.tagline")}
      </p>
    </PremiumSheet>
  );
}

// ═════════════════════════════════════════════════════════════════════════
// POSTER RENDERER — 1080×1920, premium emerald + brushed gold + cinematic
// ═════════════════════════════════════════════════════════════════════════

type RenderArgs = {
  session: SessionLite;
  mood: PlayerShareMood;
  caption: string;
  playerName: string;
  avatarUrl: string | null;
  joinedCount: number | null;
  spotsLeft: number | null;
  capacity: number;
  deepLink: string;
};

export async function renderPlayerSharePoster(args: RenderArgs): Promise<Blob> {
  return renderPoster(args);
}

async function renderPoster(args: RenderArgs): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const meta = MOOD_META[args.mood];
  const emoji = sportEmoji(args.session.sports?.name);
  const when = fmtWhen(args.session.start_at);

  // 1. Background: matte black with emerald aurora + gold corner glow
  g.fillStyle = "#050707";
  g.fillRect(0, 0, W, H);

  // Emerald aurora top
  const aurora = g.createRadialGradient(W / 2, -200, 100, W / 2, 400, 900);
  aurora.addColorStop(0, "rgba(16,185,129,0.55)");
  aurora.addColorStop(0.5, "rgba(8,84,60,0.25)");
  aurora.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = aurora;
  g.fillRect(0, 0, W, H);

  // Gold corner glow bottom-right
  const gold = g.createRadialGradient(W + 100, H + 100, 100, W + 100, H + 100, 1100);
  gold.addColorStop(0, "rgba(245,210,122,0.35)");
  gold.addColorStop(0.6, "rgba(122,90,30,0.18)");
  gold.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gold;
  g.fillRect(0, 0, W, H);

  // Subtle particles
  for (let i = 0; i < 80; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = Math.random() * 1.6 + 0.3;
    g.fillStyle = `rgba(${Math.random() > 0.5 ? "125,231,168" : "245,210,122"},${Math.random() * 0.4 + 0.1})`;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  // 2. Inner card frame (brushed dark metal)
  const pad = 56;
  roundRect(g, pad, pad, W - pad * 2, H - pad * 2, 56);
  const metal = g.createLinearGradient(0, pad, 0, H - pad);
  metal.addColorStop(0, "rgba(20,28,26,0.85)");
  metal.addColorStop(1, "rgba(8,12,11,0.92)");
  g.fillStyle = metal;
  g.fill();
  // Gold hairline border
  g.strokeStyle = "rgba(245,210,122,0.35)";
  g.lineWidth = 1.5;
  roundRect(g, pad, pad, W - pad * 2, H - pad * 2, 56);
  g.stroke();
  // Inner emerald glow ring
  g.strokeStyle = "rgba(16,185,129,0.18)";
  g.lineWidth = 1;
  roundRect(g, pad + 10, pad + 10, W - pad * 2 - 20, H - pad * 2 - 20, 48);
  g.stroke();

  // 3. Header — ILWIR wordmark + mood ribbon
  g.fillStyle = "#F5D27A";
  g.font = "900 56px 'Space Grotesk', sans-serif";
  g.textAlign = "left";
  g.fillText("ILWIR", pad + 44, pad + 88);
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.font = "700 18px 'Space Grotesk', sans-serif";
  g.fillText("· NO EGO. JUST ILWIR.", pad + 44 + 220, pad + 88);

  // Mood ribbon — top right
  const ribbonW = 380;
  const ribbonH = 56;
  const ribbonX = W - pad - 44 - ribbonW;
  const ribbonY = pad + 56;
  const ribbonGrad = g.createLinearGradient(ribbonX, 0, ribbonX + ribbonW, 0);
  ribbonGrad.addColorStop(0, "#10B981");
  ribbonGrad.addColorStop(1, "#F5D27A");
  g.fillStyle = ribbonGrad;
  roundRect(g, ribbonX, ribbonY, ribbonW, ribbonH, 28);
  g.fill();
  g.fillStyle = "#050707";
  g.font = "900 22px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText(translate(getInitialLocale(), meta.labelKey), ribbonX + ribbonW / 2, ribbonY + 36);

  // 4. Sport emoji watermark
  g.textAlign = "left";
  g.font = "180px serif";
  g.globalAlpha = 0.18;
  g.fillText(emoji, pad + 44, pad + 320);
  g.globalAlpha = 1;

  // 5. Player block — avatar circle + name
  const avX = pad + 44;
  const avY = pad + 380;
  const avR = 80;
  // Halo
  const halo = g.createRadialGradient(
    avX + avR,
    avY + avR,
    avR * 0.6,
    avX + avR,
    avY + avR,
    avR * 1.6,
  );
  halo.addColorStop(0, "rgba(16,185,129,0.55)");
  halo.addColorStop(1, "rgba(16,185,129,0)");
  g.fillStyle = halo;
  g.beginPath();
  g.arc(avX + avR, avY + avR, avR * 1.6, 0, Math.PI * 2);
  g.fill();
  // Avatar
  g.save();
  g.beginPath();
  g.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
  g.clip();
  if (args.avatarUrl) {
    try {
      const img = await loadImage(args.avatarUrl);
      g.drawImage(img, avX, avY, avR * 2, avR * 2);
    } catch {
      drawInitialAvatar(g, args.playerName, avX, avY, avR);
    }
  } else {
    drawInitialAvatar(g, args.playerName, avX, avY, avR);
  }
  g.restore();
  // Ring
  g.strokeStyle = "#F5D27A";
  g.lineWidth = 4;
  g.beginPath();
  g.arc(avX + avR, avY + avR, avR + 2, 0, Math.PI * 2);
  g.stroke();

  // Name + role
  const nameX = avX + avR * 2 + 28;
  g.fillStyle = "rgba(245,210,122,0.85)";
  g.font = "700 22px 'Space Grotesk', sans-serif";
  g.fillText("PLAYER", nameX, avY + 38);
  g.fillStyle = "#FFFFFF";
  g.font = "900 56px 'Space Grotesk', sans-serif";
  g.fillText(
    fitText(g, args.playerName, W - pad - nameX - 44, 56, "900 56px 'Space Grotesk', sans-serif"),
    nameX,
    avY + 100,
  );
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.font = "600 22px 'Space Grotesk', sans-serif";
  g.fillText(translate(getInitialLocale(), meta.toneKey), nameX, avY + 138);

  // 6. Headline (mood-specific big statement)
  const headlineY = pad + 640;
  g.fillStyle = "#FFFFFF";
  g.font = "900 84px 'Space Grotesk', sans-serif";
  g.textAlign = "left";
  const headlines: Record<PlayerShareMood, string> = {
    joined: "I JOINED.",
    squad_needed: args.spotsLeft === null ? "JOIN THE SQUAD" : `NEED ${Math.max(1, args.spotsLeft)} PLAYERS`,
    last_spots: args.spotsLeft === null ? "FINAL SPOTS." : `${Math.max(1, args.spotsLeft)} SPOTS LEFT`,
    live: "PLAYING NOW.",
    mvp_completed: "MVP. ALHAMDULILLAH.",
  };
  g.fillText(headlines[args.mood], pad + 44, headlineY);

  // 7. Session title + sport
  g.fillStyle = "rgba(255,255,255,0.85)";
  g.font = "700 36px 'Space Grotesk', sans-serif";
  wrapText(g, args.session.title, pad + 44, headlineY + 70, W - pad * 2 - 88, 44, 2);

  // 8. Compressed when + venue strip
  const stripY = headlineY + 210;
  g.fillStyle = "rgba(16,185,129,0.6)";
  g.fillRect(pad + 44, stripY, 60, 2);
  g.fillStyle = "rgba(255,255,255,0.92)";
  g.font = "500 32px 'Space Grotesk', sans-serif";
  g.fillText(`${when.day} · ${when.date} · ${when.time}`, pad + 44, stripY + 44);
  if (args.session.venue_name) {
    g.fillStyle = "rgba(255,255,255,0.62)";
    g.font = "500 26px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(
        g,
        args.session.venue_name,
        W - pad * 2 - 88,
        26,
        "500 26px 'Space Grotesk', sans-serif",
      ),
      pad + 44,
      stripY + 84,
    );
  }

  // 9. Caption — premium pull quote
  const capY = stripY + 160;
  g.fillStyle = "rgba(245,210,122,0.85)";
  g.font = "900 64px 'Space Grotesk', sans-serif";
  g.fillText('"', pad + 44, capY);
  g.fillStyle = "#FFFFFF";
  g.font = "italic 600 38px 'Space Grotesk', sans-serif";
  wrapText(g, args.caption, pad + 44 + 36, capY + 6, W - pad * 2 - 88 - 36, 48, 3);

  // 10. Spots / capacity chip (if relevant)
  if (args.capacity > 0 && args.joinedCount !== null && args.spotsLeft !== null && args.mood !== "mvp_completed") {
    const chipY = capY + 200;
    const chipW = 380;
    g.fillStyle = "rgba(16,185,129,0.12)";
    roundRect(g, pad + 44, chipY, chipW, 56, 28);
    g.fill();
    g.strokeStyle = "rgba(16,185,129,0.45)";
    g.lineWidth = 1;
    roundRect(g, pad + 44, chipY, chipW, 56, 28);
    g.stroke();
    g.fillStyle = "#7DE7A8";
    g.font = "800 22px 'Space Grotesk', sans-serif";
    g.textAlign = "center";
    g.fillText(
      `${args.joinedCount}/${args.capacity}  ·  ${args.spotsLeft} LEFT`,
      pad + 44 + chipW / 2,
      chipY + 36,
    );
    g.textAlign = "left";
  }

  // 11. Footer — QR + CTA + pillars
  const footerH = 360;
  const footerY = H - pad - footerH;
  // Footer container glass
  roundRect(g, pad + 28, footerY, W - pad * 2 - 56, footerH, 36);
  g.fillStyle = "rgba(255,255,255,0.04)";
  g.fill();
  g.strokeStyle = "rgba(245,210,122,0.18)";
  g.lineWidth = 1;
  roundRect(g, pad + 28, footerY, W - pad * 2 - 56, footerH, 36);
  g.stroke();

  // QR panel — right side
  const qrSize = 200;
  const qrPad = 22;
  const qrPanelW = qrSize + qrPad * 2;
  const qrPanelH = qrSize + qrPad * 2 + 36;
  const qrPanelX = W - pad - 44 - qrPanelW;
  const qrPanelY = footerY + 36;
  // Gold edge
  roundRect(g, qrPanelX - 2, qrPanelY - 2, qrPanelW + 4, qrPanelH + 4, 22);
  g.fillStyle = "#F5D27A";
  g.fill();
  // White body
  roundRect(g, qrPanelX, qrPanelY, qrPanelW, qrPanelH, 20);
  g.fillStyle = "#FFFFFF";
  g.fill();
  await drawQR(g, args.deepLink, qrPanelX + qrPad, qrPanelY + qrPad, qrSize);
  g.fillStyle = "#0a0a0a";
  g.font = "800 16px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText("SCAN · JOIN", qrPanelX + qrPanelW / 2, qrPanelY + qrPanelH - 14);
  g.textAlign = "left";

  // CTA pill — left of QR
  const ctaW = qrPanelX - pad - 28 - 56;
  const ctaH = 88;
  const ctaX = pad + 56;
  const ctaY = footerY + 56;
  const ctaGrad = g.createLinearGradient(ctaX, 0, ctaX + ctaW, 0);
  ctaGrad.addColorStop(0, "#10B981");
  ctaGrad.addColorStop(1, "#0D8C68");
  g.fillStyle = ctaGrad;
  roundRect(g, ctaX, ctaY, ctaW, ctaH, 44);
  g.fill();
  g.fillStyle = "#03110C";
  g.font = "900 30px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText("PULL UP ›", ctaX + ctaW / 2, ctaY + 56);
  g.textAlign = "left";

  // Hosted-by line below CTA
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.font = "600 18px 'Space Grotesk', sans-serif";
  g.fillText(
    `Hosted by ${args.session.host?.display_name ?? "your host"}`,
    ctaX + 8,
    ctaY + ctaH + 32,
  );

  // Pillars row — bottom
  const pillarsY = footerY + footerH - 50;
  g.font = "700 14px 'Space Grotesk', sans-serif";
  g.fillStyle = "rgba(245,210,122,0.75)";
  g.textAlign = "center";
  const pillarText = PILLARS.join("  ·  ");
  g.fillText(pillarText, W / 2, pillarsY);
  g.textAlign = "left";

  return new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b!), "image/png", 0.95));
}

// ═════════════════════════════════════════════════════════════════════════
// Canvas helpers
// ═════════════════════════════════════════════════════════════════════════

function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fitText(
  g: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  size: number,
  font: string,
) {
  g.save();
  g.font = font;
  if (g.measureText(text).width <= maxW) {
    g.restore();
    return text;
  }
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (g.measureText(text.slice(0, mid) + "…").width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  g.restore();
  return text.slice(0, lo) + "…";
}

function wrapText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  maxLines: number,
) {
  const words = text.split(/\s+/);
  let line = "";
  let cy = y;
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (g.measureText(test).width > maxW && line) {
      g.fillText(line, x, cy);
      cy += lineH;
      lines++;
      line = words[i];
      if (lines >= maxLines - 1) {
        const remaining = words.slice(i).join(" ");
        g.fillText(fitText(g, remaining, maxW, lineH * 0.9, g.font), x, cy);
        return;
      }
    } else {
      line = test;
    }
  }
  if (line) g.fillText(line, x, cy);
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawInitialAvatar(
  g: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  r: number,
) {
  const grad = g.createLinearGradient(x, y, x + r * 2, y + r * 2);
  grad.addColorStop(0, "#0D8C68");
  grad.addColorStop(1, "#0a4d3a");
  g.fillStyle = grad;
  g.fillRect(x, y, r * 2, r * 2);
  const initial = (name.trim()[0] ?? "?").toUpperCase();
  g.fillStyle = "#F5D27A";
  g.font = "900 64px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(initial, x + r, y + r);
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
}

async function drawQR(
  g: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
) {
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      width: size,
      margin: 0,
      color: { dark: "#050707", light: "#FFFFFF" },
      errorCorrectionLevel: "M",
    });
    const img = await loadImage(dataUrl);
    g.drawImage(img, x, y, size, size);
  } catch {
    g.fillStyle = "#cccccc";
    g.fillRect(x, y, size, size);
  }
}
