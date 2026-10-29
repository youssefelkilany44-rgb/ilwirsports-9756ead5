import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AnimatePresence, motion } from "framer-motion";
import { Copy, Trash2, Loader2, Plus, RefreshCw, Link2, User, Lock, Check, Share2, QrCode, Activity, Clock, Download, FileText, Search, ArrowUpDown, X as XIcon, Info, Flame, TrendingUp, EyeOff, Zap, AlertTriangle, Shield, Crown, Target, Handshake, Radio, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import {
  createSessionInvite,
  listSessionInvites,
  revokeSessionInvite,
} from "@/lib/sessions.functions";
import { evaluateInviteState } from "@/lib/session-access";
import { sessionLockCopy } from "@/lib/session-lock-copy";
import { buildSessionInviteShareUrl } from "@/lib/routes";
import { shareInviteToWhatsApp, type InviteImageInput } from "@/lib/invite-image";
import { InviteQrTile } from "@/components/sessions/InviteQrTile";
import { InviteSharePreviewModal } from "@/components/sessions/InviteSharePreviewModal";
import { InviteActivityFeed } from "@/components/sessions/InviteActivityFeed";
import { InviteJoinTimeline } from "@/components/sessions/InviteJoinTimeline";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { copyTextWithFallback } from "@/lib/clipboard";
import { PlayerAvatar } from "@/components/identity/PlayerAvatar";
import {
  buildInvitesCsv,
  downloadCsv,
  openInvitesPdf,
  inviteStatusFor,
  type InviteStatus,
} from "@/lib/invite-export";

type SessionMini = {
  title?: string | null;
  sport?: string | null;
  start_at?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  capacity?: number | null;
  joined_count?: number | null;
  host_name?: string | null;
  // extended optional fields for premium invite rendering
  city?: string | null;
  min_skill?: string | null;
  visibility?: string | null;
  session_type?: string | null;
  play_format?: string | null;
  gender?: string | null;
  fee_cents?: number | null;
  currency?: string | null;
  include_host?: boolean | null;
  photographer?: boolean | null;
  club_id?: string | null;
  // lock/cancel gate — enables identical disabled reason as the server.
  joins_locked?: boolean | null;
  status?: string | null;
};

/* ───────────────────────── AI invitation copywriter ───────────────────────── */

function pick<T>(arr: T[], seed: number) {
  return arr[seed % arr.length];
}
function hashStr(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function sportEmoji(sport?: string | null) {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("futsal") || s.includes("foot") || s.includes("soccer")) return "⚽";
  if (s.includes("bad")) return "🏸";
  if (s.includes("basket")) return "🏀";
  if (s.includes("tennis")) return "🎾";
  if (s.includes("pickle")) return "🥒";
  if (s.includes("volley")) return "🏐";
  if (s.includes("run") || s.includes("track")) return "🏃";
  if (s.includes("cricket")) return "🏏";
  if (s.includes("pad")) return "🎾";
  return "🔥";
}

function timeOfDayVibe(d: Date) {
  const h = d.getHours();
  if (h < 6) return "late-night";
  if (h < 11) return "morning";
  if (h < 16) return "afternoon";
  if (h < 19) return "golden-hour";
  return "night";
}

/**
 * Robust local-timezone "when" formatter. Always renders in the viewer's
 * resolved IANA timezone (Intl) and appends a short tz name (e.g. "GMT+8")
 * so screenshots of the invite are unambiguous across regions.
 * Falls back to "Soon" for missing / invalid timestamps.
 */
function formatWhenLocal(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const tz =
    (typeof Intl !== "undefined" && Intl.DateTimeFormat().resolvedOptions().timeZone) || undefined;
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: tz,
      timeZoneName: "short",
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

type AiInviteVariant =
  | "spots-final"
  | "spots-low"
  | "waitlist"
  | "late-night"
  | "morning"
  | "afternoon"
  | "golden-hour"
  | "night"
  | "pro"
  | "beginner"
  | "host"
  | "format"
  | "free"
  | "generic";

function buildAiInviteText(
  s: SessionMini,
  url: string,
  seed: number,
): { caption: string; full: string; variant: AiInviteVariant; variantIndex: number } {
  const sport = s.sport ?? "session";
  const emoji = sportEmoji(sport);
  const title = s.title ?? `${sport} session`;
  const venue = s.venue_name ?? s.venue_address ?? "Venue TBD";
  const start = s.start_at ? new Date(s.start_at) : null;
  const when = formatWhenLocal(s.start_at) ?? "Soon";

  const cap = s.capacity ?? null;
  const joined = s.joined_count ?? null;
  const spots = cap != null && joined != null ? Math.max(0, cap - joined) : null;

  const tod = start && !Number.isNaN(start.getTime()) ? timeOfDayVibe(start) : "night";
  const level = (s.min_skill ?? "").toLowerCase();
  const isPro = level.startsWith("adv") || level.startsWith("pro");
  const isBeginner = level.startsWith("beg");
  const fmt = (s.play_format ?? "").toUpperCase();
  const free = (s.fee_cents ?? null) === 0;
  const hostTag = s.host_name ? `@${s.host_name.split(/\s+/)[0]}` : "the host";

  // Tagged hook pool so we can record which variant family was rendered.
  const pool: Array<{ variant: AiInviteVariant; text: string }> = [];
  const push = (variant: AiInviteVariant, text: string) => pool.push({ variant, text });

  if (tod === "late-night") {
    push("late-night", `Late night ${sport} run live on ILWIR. Few spots left.`);
    push("late-night", `Pull up tonight ${emoji} — under the lights, real energy.`);
  }
  if (tod === "morning") {
    push("morning", `Morning ${sport} reset ${emoji} — clean start, real run.`);
    push("morning", `Sunrise ${sport} session. Lock in before the city wakes.`);
  }
  if (tod === "afternoon") {
    push("afternoon", `Midday ${sport} run ${emoji} — strong vibe, easy energy.`);
    push("afternoon", `Afternoon ${sport} session nearby. Bring the squad.`);
  }
  if (tod === "golden-hour") {
    push("golden-hour", `Golden hour ${sport} ${emoji} — perfect light, real game.`);
    push("golden-hour", `Pull up for the evening ${sport} run. Solid energy expected.`);
  }
  if (tod === "night") {
    push("night", `Tonight's ${sport} run on ILWIR ${emoji} — strong squad forming.`);
    push("night", `Night ${sport} session live. Few slots left. Lock in.`);
  }
  if (isPro) {
    push("pro", `Advanced ${sport} only ${emoji} — bring your sharpest game.`);
    push("pro", `Pro pace ${fmt || sport}. No ego, just workrate.`);
  }
  if (isBeginner) {
    push("beginner", `Beginner-friendly ${sport} ${emoji} — clean vibe, real welcome.`);
    push("beginner", `New to ${sport}? Pull up. Real coaching, zero pressure.`);
  }
  if (s.host_name) {
    push("host", `${hostTag} is hosting tonight's ${sport} run ${emoji}. Lock in.`);
    push("host", `Curated by ${hostTag} — premium ${sport} circle, limited slots.`);
  }
  if (fmt) {
    push("format", `${fmt} ${sport} on ILWIR ${emoji}. Balanced sides, real tempo.`);
    push("format", `${fmt} format · floodlights · brotherhood energy.`);
  }
  if (free) push("free", `Free ${sport} run ${emoji} — bring presence, not cash.`);

  // Urgency overrides any time-of-day variant.
  if (spots != null && spots === 1) {
    pool.unshift({
      variant: "spots-final",
      text: `Final spot for tonight's ${sport} run ${emoji} — move now.`,
    });
  } else if (spots != null && spots <= 3 && spots > 0) {
    pool.unshift({ variant: "spots-low", text: `Only ${spots} spots left ${emoji} — move fast.` });
  } else if (spots === 0) {
    pool.unshift({
      variant: "waitlist",
      text: `Waitlist forming for tonight's ${sport} run. Get on it.`,
    });
  }

  if (pool.length === 0)
    pool.push({ variant: "generic", text: `${sport} run live on ILWIR ${emoji}. Pull up.` });

  const variantIndex = seed % pool.length;
  const chosen = pool[variantIndex];
  const caption = chosen.text;
  // Premium share body — calm, athletic, minimal. Inspired by Nike Run
  // Club / Strava social shares. No emoji barrage, no "move fast" panic.
  const spotsLine =
    spots != null && spots > 0 && spots <= 5
      ? `${spots} spot${spots === 1 ? "" : "s"} left.`
      : "Limited spots.";
  const lines = [
    title,
    "",
    when,
    venue,
    fmt ? `${fmt} format` : null,
    isPro ? "Advanced pace." : isBeginner ? "Beginner-friendly." : null,
    s.host_name ? `Hosted by ${s.host_name}.` : null,
    spotsLine,
    "",
    caption,
    "",
    "Open in ILWIR:",
    url,
  ].filter((l): l is string => l !== null);
  const full = lines.join("\n");
  return { caption, full, variant: chosen.variant, variantIndex };
}

/* ───────────────────────── Countdown helpers ───────────────────────── */

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function formatCountdown(ms: number) {
  if (ms <= 0) return "expired";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

/* ───────────────────────── Smart guidance helper banner ───────────────────────── */

const HELPER_TIPS: Array<{ Icon: LucideIcon; text: string }> = [
  { Icon: Zap, text: "Share your invite on WhatsApp to fill sessions faster." },
  { Icon: Radio, text: "Live links help track who joined through your community." },
  { Icon: Shield, text: "Revoked links instantly deactivate old QR access." },
  { Icon: Handshake, text: "Every join through your invite builds ILWIR brotherhood." },
  { Icon: Crown, text: "Hosts with strong communities unlock premium reputation." },
  { Icon: Target, text: "Refresh an expired link to keep the access circle alive." },
];

function useRotatingTip(intervalMs = 5200) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % HELPER_TIPS.length), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return HELPER_TIPS[i];
}

function communityLine(usedCount: number, isActive: boolean): string | null {
  if (!isActive && usedCount === 0) return null;
  if (usedCount === 0) return "Waiting for your first brother to join.";
  if (usedCount === 1) return "1 player joined through this invite.";
  if (usedCount < 5) return `${usedCount} players joined through this invite.`;
  if (usedCount < 10)
    return `${usedCount} brothers joined — your invite is helping grow the community.`;
  return `${usedCount} joins · Brotherhood expanding`;
}

/* ───────────────────────── Component ───────────────────────── */

export function SessionInvitesSection({
  sessionId,
  isHost = true,
  session,
}: {
  sessionId: string;
  isHost?: boolean;
  session?: SessionMini;
}) {
  const qc = useQueryClient();
  const listFn = useServerFn(listSessionInvites);
  const createFn = useServerFn(createSessionInvite);
  const revokeFn = useServerFn(revokeSessionInvite);
  const now = useNow(30_000);
  const tip = useRotatingTip();

  const {
    data: invites = [],
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["session-invites", sessionId],
    queryFn: () => listFn({ data: { session_id: sessionId } }),
    enabled: isHost,
    retry: 1,
  });

  // (Premium invite URLs are built via `buildSessionInviteShareUrl` below
  //  — always canonical origin, `/invite/<TOKEN>`, no `?invite=` query.)

  const [pulseId, setPulseId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    input: InviteImageInput;
    caption: string;
    fullText: string;
    inviteId: string;
    sessionId: string;
    copyVariant: AiInviteVariant;
    copyVariantIndex: number;
  } | null>(null);

  function isDesktopUA() {
    if (typeof navigator === "undefined") return false;
    return !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
  }

  async function trackShareEvent(
    inviteId: string,
    method: string,
    hadImage: boolean,
    stage: "opened" | "completed" | "closed" | "cancelled",
    extra?: Record<string, unknown>,
  ) {
    try {
      const { currentUserId } = await import("@/lib/current-user");
      const uid = await currentUserId();
      await supabase.from("analytics_events").insert({
        name: "invite_share",
        user_id: uid,
        path: typeof window !== "undefined" ? window.location.pathname : null,
        props: {
          session_id: sessionId,
          invite_id: inviteId,
          method,
          had_image: hadImage,
          stage,
          desktop: isDesktopUA(),
          ...(extra ?? {}),
        },
      });
    } catch {
      // analytics is best-effort
    }
  }

  function inviteUrl(token?: string | null) {
    return token ? buildSessionInviteShareUrl(token) : "";
  }

  function flashPulse(id: string) {
    setPulseId(id);
    setTimeout(() => setPulseId((p) => (p === id ? null : p)), 900);
  }

  const lockCopy = sessionLockCopy(session ?? {}, "host");
  const inviteBlockedReason = lockCopy.reasonFor("createInvite");

  async function newLink() {
    if (inviteBlockedReason) {
      // Server enforces the same rule with the same string. UI short-circuits
      // to avoid a round-trip that surfaces the identical error.
      toast.message(inviteBlockedReason);
      return;
    }
    setActionBusy("new");
    try {
      const inv: any = await createFn({
        data: { session_id: sessionId, mode: "link", expires_in_days: 14 },
      });
      const url = inviteUrl(inv.token);
      const { full } = buildAiInviteText(session ?? {}, url, hashStr(inv.token ?? inv.id));
      const ok = await copyTextWithFallback(full);
      if (ok) {
        toast.success("Invite copied — ready to share", {
          description: "AI caption + deep link are on your clipboard.",
        });
        void trackShareEvent(inv.id, "new_link", false, "completed", {
          kind: "invite_link_created",
        });
      } else {
        toast.success("Invite created", {
          description: "Tap Copy to retry copying the invitation text.",
        });
        void trackShareEvent(inv.id, "new_link", false, "completed", {
          kind: "invite_link_created",
          copy_blocked: true,
        });
      }
      flashPulse(inv.id);
      refetch();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setActionBusy(null);
    }
  }

  async function copyRich(inv: any) {
    const url = inviteUrl(inv.token);
    const { full } = buildAiInviteText(session ?? {}, url, hashStr(inv.token ?? inv.id));
    const ok = await copyTextWithFallback(full);
    if (ok) {
      toast.success("Invitation copied", {
        description: "AI caption + deep link copied to clipboard.",
      });
      flashPulse(inv.id);
      void trackShareEvent(inv.id, "copy", false, "completed", { kind: "invite_copied" });
    } else {
      toast.error("Clipboard blocked — long-press the link to copy manually", {
        description: full.split("\n").slice(-1)[0],
        duration: 8000,
      });
      void trackShareEvent(inv.id, "copy", false, "completed", {
        kind: "invite_copied",
        copy_blocked: true,
      });
    }
  }

  function openSharePreview(inv: any) {
    const url = inviteUrl(inv.token);
    const { caption, full, variant, variantIndex } = buildAiInviteText(
      session ?? {},
      url,
      hashStr(inv.token ?? inv.id),
    );
    const s = session ?? {};
    const when = formatWhenLocal(s.start_at);
    const cap = s.capacity ?? null;
    const joined = s.joined_count ?? null;
    const spotsLeft = cap != null && joined != null ? Math.max(0, cap - joined) : null;
    const feeCents = s.fee_cents ?? null;
    const currency = s.currency ?? "RM";
    const feeLabel =
      feeCents != null && feeCents > 0
        ? `${currency} ${(feeCents / 100).toFixed(2).replace(/\.00$/, "")}`
        : null;
    const input: InviteImageInput = {
      title: s.title ?? `${s.sport ?? "Session"} on ILWIR`,
      sport: s.sport ?? null,
      venue: s.venue_name ?? s.venue_address ?? null,
      when,
      host: s.host_name ?? null,
      spotsLeft,
      emoji: sportEmoji(s.sport),
      url,
      caption,
      city: s.city ?? null,
      level: s.min_skill ?? null,
      visibility: s.visibility ?? null,
      sessionType: s.session_type ?? null,
      playFormat: s.play_format ?? null,
      gender: s.gender ?? null,
      isFree: feeCents != null ? feeCents === 0 : null,
      feeLabel,
      hostPlaying: s.include_host ?? null,
      photographer: s.photographer ?? null,
      clubOnly: s.club_id != null && s.visibility === "club",
      startAt: s.start_at ?? null,
    };
    flashPulse(inv.id);
    void trackShareEvent(inv.id, "preview", false, "opened", {
      copy_variant: variant,
      copy_variant_index: variantIndex,
    });
    setPreviewState({
      input,
      caption: full,
      fullText: full,
      inviteId: inv.id,
      sessionId,
      copyVariant: variant,
      copyVariantIndex: variantIndex,
    });
  }

  async function confirmShare(blob: Blob | null, captionOverride: string) {
    if (!previewState) return;
    const { input, inviteId, copyVariant, copyVariantIndex } = previewState;
    const finalText = captionOverride || previewState.fullText;
    const captionEdited = finalText !== previewState.fullText;
    setPreviewState(null);
    const result = await shareInviteToWhatsApp(input, finalText, blob);
    void trackShareEvent(inviteId, result.method, result.hadImage, "completed", {
      caption_edited: captionEdited,
      shared_without_image: !blob,
      copy_variant: copyVariant,
      copy_variant_index: copyVariantIndex,
    });
    const invForToast = (list as any[]).find((x) => x.id === inviteId);
    const joins = invForToast?.used_count ?? 0;
    const perfDesc =
      joins >= 5
        ? `${joins} players already joined through this invite — performing well`
        : joins > 0
          ? `${joins} player${joins === 1 ? "" : "s"} joined through this invite`
          : "Brotherhood is one share closer.";
    if (result.method === "desktop-web-fallback") {
      toast.success("WhatsApp Web opened", {
        description: `Attach the saved invite image. ${perfDesc}`,
      });
    } else if (result.method === "mobile-download-fallback") {
      toast.success("Invite image downloaded", {
        description: `Attach it in WhatsApp. ${perfDesc}`,
      });
    } else if (result.method === "web-share-image") {
      toast.success("Shared with image", { description: perfDesc });
    } else if (result.method === "web-share-text") {
      toast.success("WhatsApp opened with caption", { description: perfDesc });
    }
  }

  function handlePreviewClose() {
    if (previewState) {
      void trackShareEvent(previewState.inviteId, "preview", false, "closed");
    }
    setPreviewState(null);
  }

  async function revoke(id: string) {
    setActionBusy(id);
    try {
      await revokeFn({ data: { id } });
      toast.success("Invite revoked", {
        description: "QR is now disabled and the server will refuse it.",
      });
      qc.invalidateQueries({ queryKey: ["session-invites", sessionId] });
      // Real-time: refresh viewers' access state + participant gates.
      qc.invalidateQueries({ queryKey: ["session-access-state", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-access-requests", sessionId] });
      qc.invalidateQueries({ queryKey: ["session", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setActionBusy(null);
    }
  }

  async function refresh(inv: any) {
    setActionBusy(inv.id);
    try {
      await revokeFn({ data: { id: inv.id } });
      const fresh: any = await createFn({
        data: {
          session_id: sessionId,
          mode: inv.token ? "link" : "user",
          invited_user_id: inv.invited_user_id ?? undefined,
          expires_in_days: 14,
        },
      });
      if (fresh?.token) {
        const url = inviteUrl(fresh.token);
        const { full } = buildAiInviteText(session ?? {}, url, hashStr(fresh.token ?? fresh.id));
        const ok = await copyTextWithFallback(full);
        toast.success(ok ? "Fresh invite copied" : "Invite refreshed", {
          description: ok
            ? "New deep link is on your clipboard. The old link is now invalidated — anyone who already had it will be turned away."
            : "A new link is live. The old one is now invalidated — anyone who already had it will be turned away. Tap Copy on the new link if your browser blocked clipboard access.",
        });
        flashPulse(fresh.id);
        void trackShareEvent(fresh.id, "refresh", false, "completed", {
          kind: "invite_refreshed",
          previous_invite_id: inv.id,
        });
      } else {
        toast.success("Invite refreshed", {
          description: "A new link is live. The old one is now invalidated.",
        });
      }
      refetch();
      qc.invalidateQueries({ queryKey: ["session-access-state", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setActionBusy(null);
    }
  }

  /* ───── Real-time refresh ─────
   * 1. Subscribe to session_invites changes (revoke/refresh from another tab
   *    or the host's other device) and invalidate viewer access + list.
   * 2. Tick-based: when an active invite passes its expires_at, invalidate
   *    list + access state so the Join CTA updates without a reload.
   */
  useEffect(() => {
    if (!isHost) return;
    const ch = supabase.channel(`session_invites:${sessionId}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "session_invites",
        filter: `session_id=eq.${sessionId}`,
      },
      () => {
        qc.invalidateQueries({ queryKey: ["session-invites", sessionId] });
        qc.invalidateQueries({ queryKey: ["session-access-state", sessionId] });
      },
    );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [isHost, sessionId, qc]);

  const lastExpiredRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const justExpired: string[] = [];
    for (const i of (invites as any[]) ?? []) {
      if (!i.expires_at || i.revoked_at) continue;
      const ms = new Date(i.expires_at).getTime() - now;
      if (ms <= 0 && !lastExpiredRef.current.has(i.id)) {
        lastExpiredRef.current.add(i.id);
        justExpired.push(i.id);
      }
    }
    if (justExpired.length) {
      qc.invalidateQueries({ queryKey: ["session-access-state", sessionId] });
      qc.invalidateQueries({ queryKey: ["session-invites", sessionId] });
    }
  }, [now, invites, qc, sessionId]);

  /* ───── Analytics summary ───── */
  const list = invites as any[];
  const stats = useMemo(() => {
    let active = 0,
      revoked = 0,
      expired = 0,
      used = 0,
      joins = 0;
    for (const i of list) {
      const st = evaluateInviteState(i);
      if (st === "active") active++;
      else if (st === "revoked") revoked++;
      else if (st === "expired") expired++;
      if ((i.used_count ?? 0) > 0) used++;
      joins += i.used_count ?? 0;
    }
    return { active, revoked, expired, used, joins, total: list.length };
  }, [list]);

  /* ───── Filters / search / sort ───── */
  type FilterKey = "all" | InviteStatus;
  type SortKey = "created_desc" | "created_asc" | "last_used_desc" | "expires_asc";
  const [filter, setFilter] = useState<FilterKey>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("created_desc");

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = list.filter((i: any) => {
      const status = inviteStatusFor(i, now);
      if (filter === "active" && status !== "active") return false;
      if (filter === "expired" && status !== "expired") return false;
      if (filter === "revoked" && status !== "revoked") return false;
      if (filter === "used" && (i.used_count ?? 0) <= 0) return false;
      if (!q) return true;
      const hay = [
        i.token,
        i.id,
        i.profiles?.display_name,
        i.profiles?.username,
        i.creator?.display_name,
        i.creator?.username,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
    const ts = (v: any) => (v ? new Date(v).getTime() : 0);
    const sorted = [...filtered].sort((a, b) => {
      switch (sort) {
        case "created_asc":
          return ts(a.created_at) - ts(b.created_at);
        case "last_used_desc":
          return ts(b.last_used_at) - ts(a.last_used_at);
        case "expires_asc": {
          const av = ts(a.expires_at) || Number.POSITIVE_INFINITY;
          const bv = ts(b.expires_at) || Number.POSITIVE_INFINITY;
          return av - bv;
        }
        case "created_desc":
        default:
          return ts(b.created_at) - ts(a.created_at);
      }
    });
    return sorted;
  }, [list, filter, search, sort, now]);

  /* ───── Redemption notifications ─────
   * Watch for `last_used_at` advances or `used_count` increments on our
   * own invites and surface an in-app toast. Realtime subscription above
   * keeps the list fresh; this hook just compares snapshots so the host
   * gets an immediate "someone just joined via your invite" ping.
   */
  const usageSnapshotRef = useRef<Map<string, { count: number; lastUsedAt: string | null }>>(
    new Map(),
  );
  const usageReadyRef = useRef(false);
  useEffect(() => {
    const next = new Map<string, { count: number; lastUsedAt: string | null }>();
    for (const i of list) {
      next.set(i.id, {
        count: i.used_count ?? 0,
        lastUsedAt: i.last_used_at ?? null,
      });
    }
    if (!usageReadyRef.current) {
      usageSnapshotRef.current = next;
      usageReadyRef.current = list.length > 0 || isLoading === false;
      return;
    }
    for (const [id, cur] of next) {
      const prev = usageSnapshotRef.current.get(id);
      if (!prev) continue;
      const grew = cur.count > prev.count;
      const usedAdvanced = !!cur.lastUsedAt && cur.lastUsedAt !== prev.lastUsedAt;
      if (grew || usedAdvanced) {
        const inv = list.find((x: any) => x.id === id);
        const label = inv?.token
          ? `Link · ${String(inv.token).slice(0, 10)}…`
          : (inv?.profiles?.display_name ?? inv?.profiles?.username ?? "Your invite");
        toast.success(`${label} was just redeemed`, {
          description:
            cur.count > prev.count ? `Total redemptions: ${cur.count}` : "Last used moments ago",
        });
        // Best-effort in-app notification record (RLS: user inserts own).
        void (async () => {
          try {
            const { currentUserId } = await import("@/lib/current-user");
            const uid = await currentUserId();
            if (!uid) return;
            await supabase.from("analytics_events").insert({
              name: "invite_redeemed_observed",
              user_id: uid,
              path: typeof window !== "undefined" ? window.location.pathname : null,
              props: {
                session_id: sessionId,
                invite_id: id,
                used_count: cur.count,
                last_used_at: cur.lastUsedAt,
              },
            });
          } catch {
            /* analytics is best-effort */
          }
        })();
      }
    }
    usageSnapshotRef.current = next;
  }, [list, sessionId, isLoading]);

  function handleExportCsv() {
    const csv = buildInvitesCsv(list, { sessionTitle: session?.title ?? null });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    downloadCsv(`ilwir-invites-${sessionId.slice(0, 8)}-${stamp}.csv`, csv);
    toast.success("CSV downloaded");
  }

  function handleExportPdf() {
    openInvitesPdf(list, { sessionTitle: session?.title ?? null });
  }

  if (!isHost) {
    return (
      <section className="mt-6 px-5" data-testid="invites-access-denied">
        <div className="flex items-center gap-2 rounded-2xl border border-rose-400/40 bg-rose-400/5 p-3 text-rose-200">
          <Lock className="h-4 w-4" />
          <p className="text-[12px] font-semibold">
            Only the host can view or manage invites for this session.
          </p>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="mt-6 px-5">
        {/* Header */}
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
              Invite Vault
            </h3>
            <span className="rounded-full border border-emerald-core/30 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
              {stats.total}
            </span>
          </div>
          <motion.button
            whileTap={{ scale: 0.94 }}
            onClick={newLink}
            disabled={actionBusy === "new" || !!inviteBlockedReason}
            title={inviteBlockedReason ?? undefined}
            aria-disabled={!!inviteBlockedReason}
            className="group relative flex items-center gap-1.5 overflow-hidden rounded-full border border-emerald-core/50 bg-gradient-to-r from-emerald-core/20 via-emerald-core/10 to-gold/10 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-glow shadow-[0_0_18px_-4px_rgba(16,185,129,0.55)] transition-all hover:shadow-[0_0_24px_-2px_rgba(16,185,129,0.8)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            {actionBusy === "new" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <DiamondIcon className="h-3 w-3" />
            )}
            New Link
          </motion.button>
        </div>
        {inviteBlockedReason && (
          <p className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
            {inviteBlockedReason}
          </p>
        )}

        {/* Smart guidance helper banner */}
        <div className="mb-3 overflow-hidden rounded-2xl border border-emerald-core/25 bg-gradient-to-r from-emerald-core/10 via-card/60 to-gold/5 px-3 py-2 backdrop-blur">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-core/15 ring-1 ring-emerald-core/30">
              <tip.Icon aria-hidden className="h-3.5 w-3.5 text-emerald-glow" />
            </span>
            <AnimatePresence mode="wait">
              <motion.p
                key={tip.text}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.35 }}
                className="min-w-0 flex-1 line-clamp-2 text-[11px] font-medium leading-snug text-pearl/90"
              >
                {tip.text}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        {/* Analytics strip */}
        {stats.total > 0 && (
          <div className="mb-3 grid grid-cols-5 gap-1.5">
            <Stat
              label="Active"
              value={stats.active}
              tone="emerald"
              pulse={stats.active > 0}
              tip="Invite links currently usable."
            />
            <Stat label="Used" value={stats.used} tone="gold" tip="Links redeemed at least once." />
            <Stat
              label="Joins"
              value={stats.joins}
              tone="gold"
              tip="Players who joined using your invites."
            />
            <Stat
              label="Expired"
              value={stats.expired}
              tone="mist"
              tip="Invite validity ended automatically."
            />
            <Stat
              label="Revoked"
              value={stats.revoked}
              tone="rose"
              tip="Manually disabled by host."
            />
          </div>
        )}

        {/* Filters + search + sort + export */}
        {stats.total > 0 && (
          <div className="mb-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { k: "all", label: "All", n: stats.total },
                  { k: "active", label: "Active", n: stats.active },
                  { k: "used", label: "Used", n: stats.used },
                  { k: "expired", label: "Expired", n: stats.expired },
                  { k: "revoked", label: "Revoked", n: stats.revoked },
                ] as Array<{ k: FilterKey; label: string; n: number }>
              ).map((f) => {
                const active = filter === f.k;
                return (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setFilter(f.k)}
                    aria-pressed={active}
                    className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.15em] transition-colors ${
                      active
                        ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow"
                        : "border-border text-mist hover:text-pearl"
                    }`}
                  >
                    {f.label}
                    <span className="ml-1 opacity-70">{f.n}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              <label className="flex flex-1 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1.5">
                <Search className="h-3 w-3 text-mist" aria-hidden="true" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search token, invitee, or host"
                  aria-label="Search invites"
                  className="flex-1 bg-transparent text-[11px] text-pearl placeholder:text-mist focus:outline-none"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="text-mist hover:text-pearl"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                )}
              </label>
              <label className="flex items-center gap-1 rounded-full border border-border bg-card px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-mist">
                <ArrowUpDown className="h-3 w-3" aria-hidden="true" />
                <span className="sr-only">Sort invites</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  aria-label="Sort invites"
                  className="bg-transparent text-pearl focus:outline-none"
                >
                  <option value="created_desc">Newest</option>
                  <option value="created_asc">Oldest</option>
                  <option value="last_used_desc">Recently used</option>
                  <option value="expires_asc">Expiring soon</option>
                </select>
              </label>
              <button
                type="button"
                onClick={handleExportCsv}
                aria-label="Export invites as CSV"
                title="Export CSV"
                className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-emerald-glow"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                aria-label="Export invites as PDF"
                title="Export PDF"
                className="grid h-8 w-8 place-items-center rounded-full border border-border text-mist hover:text-emerald-glow"
              >
                <FileText className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-4 text-mist">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : isError ? (
          <div className="rounded-2xl border border-rose-400/40 bg-rose-500/5 p-5 text-center">
            <AlertTriangle className="mx-auto mb-2 h-5 w-5 text-rose-300" />
            <p className="text-[12px] font-semibold text-rose-100">Couldn't load your invites</p>
            <p className="mt-1 text-[10px] text-mist line-clamp-2">
              Something went wrong. Please try again.
            </p>
            <button
              type="button"
              onClick={() => refetch()}
              disabled={isRefetching}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-core/50 bg-emerald-core/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow disabled:opacity-50"
            >
              {isRefetching ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              Retry
            </button>
          </div>
        ) : null}
        {!isLoading &&
          !isError &&
          (list.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-emerald-core/30 bg-gradient-to-br from-emerald-core/5 to-gold/5 p-5 text-center">
              <DiamondIcon className="mx-auto mb-2 h-5 w-5 text-emerald-glow" />
              <p className="text-[12px] font-semibold text-pearl">No invites yet</p>
              <p className="mt-1 text-[10px] text-mist">
                Tap <span className="text-emerald-glow">New Link</span> — we'll auto-write the
                caption and copy a shareable invite.
              </p>
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card/40 p-5 text-center">
              <p className="text-[12px] font-semibold text-pearl">No invites match your filters</p>
              <button
                type="button"
                onClick={() => {
                  setFilter("all");
                  setSearch("");
                }}
                className="mt-2 rounded-full border border-emerald-core/40 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow hover:bg-emerald-core/10"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <ul className="space-y-2.5">
              <AnimatePresence initial={false}>
                {visible.map((inv: any) => {
                  const state = evaluateInviteState(inv);
                  const isLink = !!inv.token;
                  const profile = inv.profiles;
                  const expMs = inv.expires_at ? new Date(inv.expires_at).getTime() - now : null;
                  const expiringSoon = expMs != null && expMs > 0 && expMs < 86_400_000;
                  const isActive = state === "active";

                  return (
                    <motion.li
                      key={inv.id}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3 transition-all ${
                        isActive
                          ? "border-emerald-core/40 from-emerald-core/8 via-card to-card shadow-[0_0_22px_-12px_rgba(16,185,129,0.6)]"
                          : state === "expired"
                            ? "border-gold/30 from-gold/5 to-card"
                            : "border-rose-400/30 from-rose-400/5 to-card opacity-70"
                      }`}
                    >
                      {/* Pulse ring on active */}
                      {isActive && (
                        <motion.div
                          aria-hidden
                          className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-emerald-core/20 blur-2xl"
                          animate={{ opacity: [0.35, 0.7, 0.35], scale: [1, 1.15, 1] }}
                          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
                        />
                      )}
                      {/* Success flash */}
                      <AnimatePresence>
                        {pulseId === inv.id && (
                          <motion.div
                            aria-hidden
                            className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-emerald-glow/60"
                            initial={{ opacity: 0.9, scale: 0.98 }}
                            animate={{ opacity: 0, scale: 1.04 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.7 }}
                          />
                        )}
                      </AnimatePresence>

                      <div className="relative flex items-start gap-2.5">
                        {isLink ? (
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-core/25 to-gold/15 text-emerald-glow ring-1 ring-emerald-core/30">
                            <Link2 className="h-4 w-4" />
                          </div>
                        ) : inv.invited_user_id ? (
                          <PlayerAvatar
                            userId={inv.invited_user_id}
                            avatarUrl={profile?.avatar_url}
                            displayName={profile?.display_name ?? profile?.username ?? "Player"}
                            size={36}
                            className="rounded-xl"
                          />
                        ) : (
                          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-core/25 to-gold/15 text-emerald-glow ring-1 ring-emerald-core/30">
                            <User className="h-4 w-4" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-[12.5px] font-bold text-pearl">
                              {isLink
                                ? `Link · ${String(inv.token).slice(0, 10)}…`
                                : (profile?.display_name ?? profile?.username ?? "Invited player")}
                            </p>
                            <StateBadge state={state} expiringSoon={expiringSoon} />
                            {isActive && (inv.used_count ?? 0) >= 5 && (
                              <PerfChip
                                tone="rose"
                                icon={Flame}
                                label="Hot"
                                tip="5+ joins through this invite."
                              />
                            )}
                            {isActive &&
                              (inv.used_count ?? 0) >= 2 &&
                              (inv.used_count ?? 0) < 5 && (
                                <PerfChip
                                  tone="gold"
                                  icon={TrendingUp}
                                  label="Trending"
                                  tip="Multiple joins recently."
                                />
                              )}
                            {isActive &&
                              (() => {
                                const cap = session?.capacity ?? null;
                                const jc = session?.joined_count ?? null;
                                const sl = cap != null && jc != null ? Math.max(0, cap - jc) : null;
                                return sl != null && sl > 0 && sl <= 2 ? (
                                  <PerfChip
                                    tone="emerald"
                                    icon={Zap}
                                    label={`Last ${sl}`}
                                    tip="Almost no spots left in this session."
                                  />
                                ) : null;
                              })()}
                            {!isLink && (
                              <PerfChip
                                tone="mist"
                                icon={EyeOff}
                                label="Private"
                                tip="Direct invite to a specific player."
                              />
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] uppercase tracking-[0.14em] text-mist">
                            <span
                              className="inline-flex items-center gap-1"
                              title="Players who joined using this invite"
                            >
                              <Activity className="h-2.5 w-2.5" />
                              {inv.used_count ?? 0} join{(inv.used_count ?? 0) === 1 ? "" : "s"}
                            </span>
                            {expMs != null && (
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  expiringSoon ? "text-gold" : ""
                                }`}
                                title="Time remaining before this invite expires"
                              >
                                <Clock className="h-2.5 w-2.5" />
                                {expMs > 0 ? formatCountdown(expMs) : "expired"}
                              </span>
                            )}
                            {!inv.expires_at && isActive && (
                              <span className="text-emerald-glow/80">No expiry</span>
                            )}
                          </div>

                          {(() => {
                            const line = communityLine(inv.used_count ?? 0, isActive);
                            if (!line) return null;
                            return (
                              <p className="mt-1.5 text-[10.5px] font-medium text-emerald-glow/80">
                                {line}
                              </p>
                            );
                          })()}
                        </div>

                        {isLink && inv.token && (
                          <InviteQrTile
                            url={inviteUrl(inv.token)}
                            state={state as "active" | "expired" | "revoked"}
                            size={104}
                            label={isActive ? "Scan to join" : "Inactive"}
                          />
                        )}
                      </div>

                      <InviteActivityFeed invite={inv} now={now} />

                      {/* Action row */}
                      {isActive && isLink && (
                        <div className="relative mt-3 flex items-center gap-1.5">
                          <ActionBtn
                            onClick={() => copyRich(inv)}
                            label="Copy"
                            tone="pearl"
                            icon={pulseId === inv.id ? Check : Copy}
                          />
                          <ActionBtn
                            onClick={() => openSharePreview(inv)}
                            label="WhatsApp"
                            tone="whatsapp"
                            icon={Share2}
                          />
                          <ActionBtn
                            onClick={() => refresh(inv)}
                            label="Refresh"
                            tone="gold"
                            icon={RefreshCw}
                            busy={actionBusy === inv.id}
                          />
                          <ActionBtn
                            onClick={() => {
                              const url = inviteUrl(inv.token);
                              // Internal preview nav uses `token` / `u` query
                              // params — never `?invite=`, which is reserved
                              // for legacy public links we no longer emit.
                              window.open(
                                `/sessions/${sessionId}/qr?token=${encodeURIComponent(
                                  inv.token,
                                )}&u=${encodeURIComponent(url)}`,
                                "_blank",
                              );
                            }}
                            label="QR"
                            tone="pearl"
                            icon={QrCode}
                          />

                          <button
                            onClick={() => revoke(inv.id)}
                            aria-label="Revoke invite"
                            disabled={actionBusy === inv.id}
                            className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full border border-rose-400/40 text-rose-300 transition-colors hover:bg-rose-400/10 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}

                      {!isActive && (
                        <div className="relative mt-3 flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-mist">
                            {state === "revoked" ? "Link invalidated" : "Invite expired"}
                          </span>
                          <button
                            onClick={() => refresh(inv)}
                            disabled={actionBusy === inv.id}
                            className="flex items-center gap-1 rounded-full border border-emerald-core/40 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-glow hover:bg-emerald-core/10 disabled:opacity-50"
                          >
                            {actionBusy === inv.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            Re-issue
                          </button>
                        </div>
                      )}

                      {isLink && (
                        <InviteJoinTimeline
                          inviteId={inv.id}
                          usedCount={inv.used_count ?? 0}
                          sessionTitle={session?.title ?? null}
                        />
                      )}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          ))}
      </section>
      {previewState && (
        <InviteSharePreviewModal
          open
          onClose={handlePreviewClose}
          onConfirm={confirmShare}
          input={previewState.input}
          caption={previewState.caption}
          desktop={isDesktopUA()}
          onPosterGenerated={({ bytes, durationMs, attempt }) =>
            void trackShareEvent(previewState.inviteId, "preview", true, "opened", {
              kind: "invite_poster_generated",
              bytes,
              duration_ms: durationMs,
              attempt,
              copy_variant: previewState.copyVariant,
            })
          }
          onPosterFailed={({ message, attempt }) =>
            void trackShareEvent(previewState.inviteId, "preview", false, "opened", {
              kind: "invite_poster_failed",
              message,
              attempt,
            })
          }
        />
      )}
    </>
  );
}

/* ───────────────────────── Sub-components ───────────────────────── */

function Stat({
  label,
  value,
  tone,
  pulse,
  tip,
}: {
  label: string;
  value: number;
  tone: "emerald" | "gold" | "mist" | "rose";
  pulse?: boolean;
  tip?: string;
}) {
  const color =
    tone === "emerald"
      ? "text-emerald-glow border-emerald-core/30 bg-emerald-core/5"
      : tone === "gold"
        ? "text-gold border-gold/30 bg-gold/5"
        : tone === "rose"
          ? "text-rose-300 border-rose-400/30 bg-rose-400/5"
          : "text-mist border-border bg-card";
  return (
    <div
      title={tip}
      aria-label={tip ? `${label}: ${tip}` : label}
      className={`group relative overflow-hidden rounded-xl border px-2 py-1.5 text-center ${color}`}
    >
      {pulse && (
        <motion.div
          aria-hidden
          className="absolute inset-0 bg-emerald-core/10"
          animate={{ opacity: [0.15, 0.4, 0.15] }}
          transition={{ duration: 2.6, repeat: Infinity }}
        />
      )}
      <p className="relative text-[14px] font-black leading-none">{value}</p>
      <p className="relative mt-0.5 flex items-center justify-center gap-0.5 text-[8.5px] font-bold uppercase tracking-[0.2em] opacity-80">
        {label}
        {tip && <Info className="h-2 w-2 opacity-60" aria-hidden="true" />}
      </p>
    </div>
  );
}

function StateBadge({ state, expiringSoon }: { state: string; expiringSoon?: boolean }) {
  if (state === "active") {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.18em] ${
          expiringSoon ? "bg-gold/15 text-gold" : "bg-emerald-core/15 text-emerald-glow"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            expiringSoon ? "bg-gold animate-pulse" : "bg-emerald-glow animate-pulse"
          }`}
        />
        {expiringSoon ? "Ending soon" : "Live"}
      </span>
    );
  }
  if (state === "expired")
    return (
      <span className="rounded-full bg-gold/15 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.18em] text-gold">
        Expired
      </span>
    );
  return (
    <span className="rounded-full bg-rose-400/15 px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.18em] text-rose-300">
      Revoked
    </span>
  );
}

function ActionBtn({
  onClick,
  label,
  icon: Icon,
  tone,
  busy,
}: {
  onClick: () => void;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: "pearl" | "whatsapp" | "gold";
  busy?: boolean;
}) {
  const base =
    "group flex flex-1 items-center justify-center gap-1 rounded-full border px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.15em] transition-all active:scale-95";
  const cls =
    tone === "whatsapp"
      ? "border-[#25D366]/50 bg-[#25D366]/10 text-[#7CE7A3] hover:bg-[#25D366]/20 hover:shadow-[0_0_16px_-4px_rgba(37,211,102,0.7)]"
      : tone === "gold"
        ? "border-gold/40 text-gold hover:bg-gold/10 hover:shadow-[0_0_14px_-4px_rgba(212,175,55,0.7)]"
        : "border-border text-pearl hover:border-emerald-core/40 hover:text-emerald-glow";
  return (
    <motion.button
      whileTap={{ scale: 0.94 }}
      onClick={onClick}
      disabled={busy}
      className={`${base} ${cls} disabled:opacity-50`}
    >
      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />}
      <span className="hidden xs:inline sm:inline">{label}</span>
    </motion.button>
  );
}

function PerfChip({
  tone,
  icon: Icon,
  label,
  tip,
}: {
  tone: "emerald" | "gold" | "rose" | "mist";
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  tip?: string;
}) {
  const cls =
    tone === "emerald"
      ? "border-emerald-core/40 bg-emerald-core/15 text-emerald-glow shadow-[0_0_10px_-4px_rgba(16,185,129,0.7)]"
      : tone === "gold"
        ? "border-gold/40 bg-gold/15 text-gold"
        : tone === "rose"
          ? "border-rose-400/40 bg-rose-400/15 text-rose-300"
          : "border-border bg-card text-mist";
  return (
    <span
      title={tip}
      aria-label={tip ? `${label}: ${tip}` : label}
      className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.18em] ${cls}`}
    >
      <Icon className="h-2.5 w-2.5" />
      {label}
    </span>
  );
}
