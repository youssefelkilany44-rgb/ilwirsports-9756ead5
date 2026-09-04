/**
 * PlayerCardExportSheet — premium download flow for the player card.
 *
 * Replaces the SVG-fetch flow. Fetches identity + (self-only) athlete stats,
 * generates a QR for /u/{handle}, renders <PlayerCardArtwork> off-screen at
 * either 1080×1080 or 1080×1920, and rasterizes via html-to-image. Downloads
 * the PNG and copies the selected caption to the clipboard.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
// html-to-image is dynamically imported in the click handler so its
// browser-only globals never run during SSR.
import QRCode from "qrcode";
import { Download, Loader2, Share2, Instagram, MessageCircle, X, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Dialog, DialogPortal, DialogTitle, DialogClose } from "@/components/ui/dialog";
import { getPlayerQuickProfile } from "@/lib/player-identity.functions";
import { getAthleteStats } from "@/lib/athlete-stats.functions";
import { useUserId } from "@/hooks/use-user-id";
import { useIsAdmin } from "@/lib/use-is-admin";
import { shareImageWithCaption, type ShareTarget } from "@/lib/native-share";
import { track } from "@/lib/analytics";
import { shareUrl } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { TIER_ORDER, TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";
import { useMembership } from "@/hooks/use-membership";
import { recordPlayerCardShare, getCardReferralCount } from "@/lib/player-share.functions";
import { PlayerCardArtwork, type PlayerCardData } from "@/components/identity/PlayerCardArtwork";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  userId: string;
  handle: string;
  displayName: string;
};

type Aspect = "square" | "story";

const CAPTIONS = (data: {
  level: number;
  streak: number;
  ovr: number | null;
  sport: string | null;
}) => {
  const ovrStr = data.ovr != null ? ` · OVR ${data.ovr}` : "";
  const sportStr = data.sport ? ` ${data.sport}.` : "";
  return [
    `Lv ${data.level}${ovrStr} and rising 🔥 No Ego. Just ILWIR. Come play → ilwirsports.app/play`,
    `${data.streak}-day streak${ovrStr}.${sportStr} Built with purpose, driven by passion → ilwirsports.app/play`,
    `Sport. Brotherhood. Identity. This is my ILWIR card. Come build yours → ilwirsports.app/play`,
  ];
};

function normalizeMembershipTier(value: unknown): MembershipTier | null {
  return value === "free" || value === "plus" || value === "pro" || value === "elite"
    ? value
    : null;
}

export function PlayerCardExportSheet({ open, onOpenChange, userId, handle, displayName }: Props) {
  const { t } = useI18n();
  const viewerId = useUserId();
  const isSelf = !!viewerId && viewerId === userId;
  const membership = useMembership();

  const fetchQuick = useServerFn(getPlayerQuickProfile);
  const fetchStats = useServerFn(getAthleteStats);
  const fetchReferrals = useServerFn(getCardReferralCount);
  const recordCardShare = useServerFn(recordPlayerCardShare);

  const referrals = useQuery({
    queryKey: ["card-export-referrals", userId],
    enabled: open,
    staleTime: 60_000,
    queryFn: () => fetchReferrals({ data: { userId } }),
  });

  const quick = useQuery({
    queryKey: ["card-export-quick", userId],
    enabled: open,
    staleTime: 60_000,
    queryFn: () => fetchQuick({ data: { userId } }),
  });
  const stats = useQuery({
    queryKey: ["card-export-stats", userId],
    enabled: open && isSelf,
    staleTime: 60_000,
    queryFn: () => fetchStats(),
  });

  const [aspect, setAspect] = useState<Aspect>("square");
  const [captionIdx, setCaptionIdx] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | ShareTarget | "download">(null);
  const isAdmin = useIsAdmin();
  const [tierOverride, setTierOverride] = useState<MembershipTier | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  // Profile URL with referral marker — credits the sharer +50 XP when a new
  // user signs up after landing here. Both the QR and the captions use it.
  const refUrl = useMemo(() => `${shareUrl.user(handle)}?ref=card`, [handle]);

  // Generate QR once we know the handle.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    QRCode.toDataURL(refUrl, {
      margin: 0,
      width: 280,
      errorCorrectionLevel: "M",
      color: { dark: "#0a0a0a", light: "#00000000" },
    })
      .then((u) => {
        if (alive) setQrDataUrl(u);
      })
      .catch(() => {
        /* QR is optional */
      });
    return () => {
      alive = false;
    };
  }, [open, refUrl]);

  // Sheet-open analytics — fired once per open.
  const resolvedTier =
    tierOverride ??
    (isSelf
      ? membership.isResolved
        ? membership.tier
        : null
      : normalizeMembershipTier(quick.data?.display_tier));
  const membershipUnavailable =
    isSelf && (membership.isError || (membership.isReady && !membership.isResolved));
  useEffect(() => {
    if (!open) return;
    track("share_card_opened", { tier: resolvedTier, aspect, surface: "player_card" });
  }, [open, resolvedTier, aspect]);

  const cardData: PlayerCardData | null = useMemo(() => {
    if (!quick.data) return null;
    const q = quick.data;
    const s = isSelf ? stats.data : null;
    const achievementsCount = s?.achievements?.filter((a) => a.unlocked).length ?? 0;
    const pinned = (s?.achievements ?? [])
      .filter((a) => a.unlocked)
      .slice(0, 3)
      .map((a) => ({ label: a.title, tier: a.tier }));
    const ovr = typeof s?.ovr === "number" ? s.ovr : null;
    const sports = (q.sports ?? []).map((sp) => sp.name).filter(Boolean);
    if (!resolvedTier) return null;
    return {
      name: q.display_name ?? handle,
      handle: q.username ?? handle,
      avatarUrl: q.avatar_url,
      level: q.identity.level,
      tierName: q.identity.tier_name,
      totalXp: q.identity.total_xp,
      streakDays: s?.streak?.current ?? 0,
      bestRank: q.identity.best_rank,
      achievementsCount,
      pinnedBadges: pinned,
      stats: s?.stats ?? null,
      qrDataUrl,
      membershipTier: resolvedTier,
      ovr,
      sports,
    };
  }, [quick.data, stats.data, isSelf, handle, qrDataUrl, resolvedTier]);

  const captions = useMemo(
    () =>
      CAPTIONS({
        level: cardData?.level ?? 1,
        streak: cardData?.streakDays ?? 0,
        ovr: cardData?.ovr ?? null,
        sport: cardData?.sports?.[0] ?? null,
      }),
    [cardData?.level, cardData?.streakDays, cardData?.ovr, cardData?.sports],
  );

  const rasterize = async (): Promise<Blob> => {
    if (!stageRef.current) throw new Error("Stage not ready");
    await new Promise((r) => setTimeout(r, 80));
    const node = stageRef.current.firstElementChild as HTMLElement | null;
    if (!node) throw new Error("Card not mounted");
    const { toBlob } = await import("html-to-image");
    const blob = await toBlob(node, {
      cacheBust: true,
      pixelRatio: 1,
      backgroundColor: "#0a0a0a",
      skipFonts: false,
    });
    if (!blob) throw new Error("Couldn't render image");
    return blob;
  };

  const filename = () => `${handle}-ilwir-${aspect === "story" ? "story" : "card"}.png`;

  const runShare = async (target: ShareTarget | "download") => {
    if (!cardData) return;
    setBusy(target);
    const t0 = Date.now();
    // Analytics: which surface is the user reaching for?
    track("player_card_share_clicked", {
      channel: target,
      aspect,
      caption_idx: captionIdx,
      level: cardData.level,
      tier: cardData.membershipTier,
    });
    try {
      const blob = await rasterize();
      const baseCaption = captions[captionIdx] ?? captions[0];
      // Append the referral-tagged profile URL so signups credit the sharer.
      const caption = `${baseCaption}\n\n${refUrl}`;
      if (target === "download") {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename();
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        try {
          await navigator.clipboard.writeText(caption);
        } catch {}
        toast.success("Card downloaded — caption copied");
        track("share_card_downloaded", { tier: resolvedTier, aspect });
      } else {
        await shareImageWithCaption({
          blob,
          filename: filename(),
          caption,
          target,
        });
      }
      track("player_card_share_completed", {
        channel: target,
        aspect,
        duration_ms: Date.now() - t0,
        ok: true,
      });
      // +5 XP daily cap — fire-and-forget, only when sharing self's card.
      if (isSelf) {
        try {
          const res = await recordCardShare({
            data: {
              channel:
                target === "download"
                  ? "download"
                  : (target as "whatsapp" | "instagram_story" | "system"),
              aspect,
            },
          });
          if (res?.awarded) toast.success("+5 XP · Share rewarded");
        } catch {
          /* silent */
        }
      }
    } catch (e: any) {
      track("player_card_share_completed", {
        channel: target,
        aspect,
        duration_ms: Date.now() - t0,
        ok: false,
        reason: e?.message ?? "unknown",
      });
      toast.error(e?.message ?? "Couldn't export card");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPortal>
        <DialogPrimitive.Content
          onInteractOutside={(e) => {
            e.preventDefault();
            onOpenChange(false);
          }}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => {
            // Don't trap pointer events on the page chrome (bottom nav etc.)
            e.preventDefault();
          }}
          className="fixed left-1/2 top-1/2 z-[200] flex max-h-[85vh] w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-gold/30 bg-card p-0 shadow-2xl sm:max-h-[90vh] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          {/* Sticky header with always-visible close */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-gold/15 bg-card px-5 py-3">
            <DialogTitle className="font-display text-base tracking-wide">
              Your ILWIR Card
            </DialogTitle>
            <DialogClose
              aria-label="Close"
              className="flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 text-xs font-semibold text-foreground transition hover:bg-white/10 active:scale-95"
            >
              <X className="h-4 w-4" />
              Close
            </DialogClose>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-4">
            {/* Lifetime referrals — credited via /u/{handle}?ref=card */}
            {isSelf && (
              <div className="flex items-center justify-between rounded-2xl border border-gold/20 bg-gold/[0.06] px-4 py-2.5">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-foreground/70">
                  <DiamondIcon className="h-3.5 w-3.5 text-gold" />
                  Referrals
                </div>
                <div className="text-right">
                  <div className="font-display text-lg font-black leading-none text-gold">
                    {referrals.data?.count ?? 0}
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-foreground/50">
                    +50 XP each
                  </div>
                </div>
              </div>
            )}

            {/* Aspect toggle */}
            <div className="grid grid-cols-2 gap-2">
              {(["square", "story"] as Aspect[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAspect(a)}
                  className={cn(
                    "rounded-2xl border px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] transition active:scale-[0.98]",
                    aspect === a
                      ? "border-gold/60 bg-gold/15 text-gold"
                      : "border-white/10 bg-white/[0.03] text-foreground/70 hover:text-foreground",
                  )}
                >
                  {a === "square" ? "Square · 1:1" : "Story · 9:16"}
                </button>
              ))}
            </div>

            {/* Live preview — fixed 320px wide, scaled from 1080px artwork */}
            {(() => {
              const PREVIEW_W = 320;
              const SCALE = PREVIEW_W / 1080;
              const previewH =
                aspect === "square" ? PREVIEW_W : Math.round(PREVIEW_W * (1920 / 1080));
              return (
                <div
                  className="relative mx-auto overflow-hidden rounded-2xl border border-white/10 bg-black/40"
                  style={{ width: PREVIEW_W, height: previewH }}
                >
                  {quick.isLoading || (isSelf && membership.isLoading) ? (
                    <div className="flex h-full w-full items-center justify-center text-foreground/60">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  ) : !cardData ? (
                    <div className="flex h-full w-full items-center justify-center px-5 text-center text-xs text-foreground/60">
                      {membershipUnavailable
                        ? `${t("membership.statusUnavailable")} ${t("membership.statusCardPending")}`
                        : "Card data unavailable right now."}
                    </div>
                  ) : (
                    <div
                      style={{
                        transformOrigin: "top left",
                        transform: `scale(${SCALE})`,
                        width: 1080,
                        height: aspect === "square" ? 1080 : 1920,
                      }}
                    >
                      <PlayerCardArtwork aspect={aspect} {...cardData} />
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Captions */}
            {cardData ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-gold/80">
                  <DiamondIcon className="h-3.5 w-3.5" /> Ready captions
                </div>
                <div className="space-y-1.5">
                  {captions.map((c, i) => {
                    const selected = captionIdx === i;
                    const copied = copiedIdx === i;
                    const copyCaption = async (e: React.MouseEvent) => {
                      e.stopPropagation();
                      const full = `${c}\n\n${refUrl}`;
                      try {
                        const { copyTextWithFallback } = await import("@/lib/clipboard");
                        const ok = await copyTextWithFallback(full);
                        if (ok) {
                          setCopiedIdx(i);
                          toast.success("Caption copied");
                          track("share_card_caption_copied", {
                            tier: resolvedTier,
                            aspect,
                            index: i,
                          });
                          setTimeout(() => setCopiedIdx((v) => (v === i ? null : v)), 1800);
                        } else {
                          toast.error("Couldn't copy");
                        }
                      } catch {
                        toast.error("Couldn't copy");
                      }
                    };
                    return (
                      <div
                        key={i}
                        className={cn(
                          "flex items-start gap-2 rounded-xl border px-3 py-2 transition",
                          selected
                            ? "border-gold/50 bg-gold/10"
                            : "border-white/10 bg-white/[0.02]",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setCaptionIdx(i)}
                          className={cn(
                            "flex-1 text-left text-[12px] leading-snug",
                            selected
                              ? "text-foreground"
                              : "text-foreground/70 hover:text-foreground",
                          )}
                        >
                          {c}
                        </button>
                        <button
                          type="button"
                          onClick={copyCaption}
                          aria-label={copied ? "Copied" : "Copy caption"}
                          className={cn(
                            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition active:scale-95",
                            copied
                              ? "border-emerald-glow/60 bg-emerald-glow/15 text-emerald-glow"
                              : "border-white/10 bg-white/[0.04] text-foreground/70 hover:text-foreground",
                          )}
                        >
                          {copied ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Staff-only tier preview override (Stage 5 readiness). */}
            {isAdmin && (
              <div className="rounded-2xl border border-gold/20 bg-gold/[0.04] px-3 py-2.5">
                <p className="mb-1.5 font-display text-[9px] font-bold uppercase tracking-[0.28em] text-gold/80">
                  Staff · tier preview
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {TIER_ORDER.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTierOverride(t)}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] transition",
                        (tierOverride ?? "free") === t
                          ? "border-gold/60 bg-gold/15 text-gold"
                          : "border-white/10 bg-white/[0.02] text-foreground/60 hover:text-foreground",
                      )}
                    >
                      {TIER_LABEL[t]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Share / Download actions */}
            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => runShare("whatsapp")}
                disabled={!!busy || !cardData}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow px-3 py-3 font-display text-[12px] font-bold uppercase tracking-[0.2em] text-onyx transition active:scale-[0.98] disabled:opacity-60"
              >
                {busy === "whatsapp" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MessageCircle className="h-4 w-4" />
                )}
                Share to WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  setAspect("story");
                  // give state a tick so the off-screen stage re-renders at 9:16
                  setTimeout(() => void runShare("instagram_story"), 50);
                }}
                disabled={!!busy || !cardData}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#f58529] via-[#dd2a7b] to-[#8134af] px-3 py-3 font-display text-[12px] font-bold uppercase tracking-[0.2em] text-white transition active:scale-[0.98] disabled:opacity-60"
              >
                {busy === "instagram_story" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Instagram className="h-4 w-4" />
                )}
                Share to Instagram Story
              </button>
              <button
                type="button"
                onClick={() => runShare("download")}
                disabled={!!busy || !cardData}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-gold/50 bg-gradient-to-r from-gold/20 to-gold/10 px-3 py-3 font-display text-[12px] font-bold uppercase tracking-[0.2em] text-gold transition active:scale-[0.98] disabled:opacity-60"
              >
                {busy === "download" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download PNG
              </button>
            </div>
            <p className="text-center text-[10px] text-foreground/50">
              Image is saved to your device first, then the share sheet opens with caption attached.
            </p>
            {/* Tier upsell + marketing line */}
            {cardData ? (
              <div className="space-y-1.5 rounded-2xl border border-gold/20 bg-gradient-to-b from-gold/[0.06] to-transparent px-4 py-3 text-center">
                <p className="font-display text-[12px] font-bold tracking-wide text-gold">
                  Show the world your game.
                </p>
                <p className="text-[10.5px] leading-relaxed text-foreground/65">
                  Your card shines brighter by tier — ILWIR Elite cards are gold-framed.{" "}
                  <a href="/membership" className="text-gold underline-offset-2 hover:underline">
                    Upgrade to unlock your luxury card.
                  </a>
                </p>
              </div>
            ) : null}
            {/* Unused-import guard so Share2 stays imported for future surfaces */}
            <span className="hidden">
              <Share2 />
            </span>
          </div>

          {/* Off-screen full-resolution stage used for capture (1080px wide) */}
          <div
            ref={stageRef}
            aria-hidden
            style={{
              position: "fixed",
              top: 0,
              left: 0,
              width: 1080,
              height: aspect === "story" ? 1920 : 1080,
              pointerEvents: "none",
              opacity: 0,
              zIndex: -1,
              overflow: "hidden",
            }}
          >
            {cardData ? <PlayerCardArtwork aspect={aspect} exportSafe {...cardData} /> : null}
          </div>
          {/* Suppress unused-name reference */}
          <span className="sr-only">{displayName}</span>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
