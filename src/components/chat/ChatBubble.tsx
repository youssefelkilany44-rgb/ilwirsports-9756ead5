/**
 * Shared, type-aware chat bubble used by the session chat (variant "group")
 * and — in a future migration — DMs (variant "dm").
 *
 * The bubble owns presentation only. Data, reactions toggle, delete,
 * reply targeting, emoji picker open/close state, and read-receipts are
 * all passed in by the parent so existing realtime + read-marker logic
 * stays untouched.
 *
 * Mobile fit (375px target):
 *   - bubble column max-width 78% of row
 *   - reactions render as an overlapping pill (ReactionPill); bubble adds
 *     `pb-3` when reactions are present so the pill doesn't collide with
 *     the next message
 *   - sender name/avatar only render in "group" variant when showHeader/
 *     showAvatar are true (consecutive same-sender messages tighten up)
 *
 * PlayerChip exception: this surface intentionally keeps raw AvatarTier +
 * userColor() name primitives. The fixed w-9 avatar gutter sits beside a
 * separate bubble column, and the sender name is rendered above the bubble
 * with per-user color tinting — neither shape fits PlayerChip's single
 * horizontal row. See PlayerChip.tsx "Documented exceptions" block.
 */
import { Trash2, Clock, Check } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { TierName } from "@/components/identity/TierName";

import { VoiceBubble } from "@/components/chat/VoiceBubble";
import { useFreshChatMediaUrl } from "@/hooks/use-fresh-chat-media-url";
import { EmojiPicker, ReactTrigger } from "@/components/chat/ReactionBar";
import { ReactionPill, type ReactionLite } from "@/components/chat/ReactionPill";
import { ReplyQuote, type QuoteSource } from "@/components/chat/ReplyQuote";
import { SwipeToReply } from "@/components/chat/SwipeToReply";
import { userColor } from "@/components/chat/userColor";
import { useLongPress } from "@/hooks/use-long-press";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type ChatBubbleMsg = {
  id: string;
  user_id: string;
  body: string | null;
  media_url: string | null;
  kind: "text" | "image" | "video" | "voice" | "system";
  duration_ms: number | null;
  media_width: number | null;
  media_height: number | null;
  deleted_at: string | null;
  created_at: string;
  profiles?: {
    display_name: string | null;
    avatar_url: string | null;
    display_tier?: string | null;
    is_verified?: boolean | null;
  } | null;
  pending?: boolean;
  failed?: boolean;
  deliveryUnknown?: boolean;
};

export type Reader = { display_name: string | null };

export function ChatBubble({
  variant,
  msg,
  mine,
  showHeader,
  showAvatar,
  reactions,
  meId,
  readers,
  quoted,
  canDelete,
  readOnly,
  pickerOpen,
  onOpenPicker,
  onClosePicker,
  onPickEmoji,
  onToggleReaction,
  onDelete,
  onReply,
  onRetry,
  onJumpToQuoted,
  bubbleRef,
}: {
  variant: "dm" | "group";
  msg: ChatBubbleMsg;
  mine: boolean;
  showHeader: boolean;
  showAvatar: boolean;
  reactions: ReactionLite[];
  meId: string | null;
  readers: Reader[];
  quoted: QuoteSource | null;
  canDelete: boolean;
  readOnly: boolean;
  pickerOpen: boolean;
  onOpenPicker: () => void;
  onClosePicker: () => void;
  onPickEmoji: (emoji: string) => void;
  onToggleReaction: (emoji: string) => void;
  onDelete: () => void;
  onReply: () => void;
  onRetry?: () => void;
  onJumpToQuoted?: () => void;
  /** Optional ref for scroll-to-message-on-quote-tap. */
  bubbleRef?: (el: HTMLDivElement | null) => void;
}) {
  const { t } = useI18n();
  const deleted = !!msg.deleted_at;
  const hasReactions = reactions.length > 0;
  const isGroup = variant === "group";
  const mediaUrl = useFreshChatMediaUrl(msg.media_url);
  const longPress = useLongPress({
    onLongPress: () => {
      if (readOnly || deleted) return;
      onOpenPicker();
    },
  });

  return (
    <SwipeToReply mine={mine} onReply={onReply} disabled={readOnly || deleted}>
      <div
        ref={bubbleRef}
        className={`group flex pb-2 ${mine ? "justify-end" : "justify-start"}`}
        data-message-id={msg.id}
      >
        <div className={`flex max-w-[78%] gap-2 ${mine ? "flex-row-reverse" : ""}`}>
          {isGroup && !mine && (
            <div className="w-11 shrink-0">
              {showAvatar ? (
                <AvatarTier
                  userId={msg.user_id}
                  avatarUrl={msg.profiles?.avatar_url ?? null}
                  displayName={msg.profiles?.display_name ?? null}
                  tier={asDisplayTier(msg.profiles?.display_tier)}
                  size={40}
                />
              ) : null}
            </div>
          )}
          <div className="relative min-w-0">
            {isGroup && !mine && showHeader && (
              <p className={`mb-0.5 px-1 text-[11px] ${userColor(msg.user_id)}`}>
                <TierName
                  name={msg.profiles?.display_name ?? t("chats.common.player")}
                  tier={msg.profiles?.display_tier}
                  verified={!!msg.profiles?.is_verified}
                  verifiedSize="xs"
                />
              </p>
            )}

            <div className={`flex items-center gap-1.5 ${mine ? "flex-row-reverse" : ""}`}>
              <div
                className={cn("relative transition-opacity", msg.pending && "opacity-60")}
                {...longPress}
              >
                {deleted ? (
                  <div className="rounded-2xl border border-border bg-card px-3 py-2 text-xs italic text-mist">
                    {t("chats.message.deleted")}
                  </div>
                ) : msg.kind === "image" && mediaUrl ? (
                  <div
                    className={`relative overflow-hidden rounded-2xl ${hasReactions ? "mb-3" : ""}`}
                  >
                    {quoted && (
                      <div className="px-2 pt-2">
                        <ReplyQuote quote={quoted} mine={mine} onJump={onJumpToQuoted} />
                      </div>
                    )}
                    <a href={mediaUrl} target="_blank" rel="noopener noreferrer" className="block">
                      <SmartImage
                        src={mediaUrl}
                        width={msg.media_width ?? 260}
                        height={msg.media_height ?? undefined}
                        quality={70}
                        loading="lazy"
                        alt=""
                        surface="chat-media"
                        className="max-h-72 w-auto max-w-[260px] object-cover"
                      />
                    </a>
                    <ReactionPill
                      reactions={reactions}
                      meId={meId}
                      mine={mine}
                      onToggle={onToggleReaction}
                    />
                  </div>
                ) : msg.kind === "video" && mediaUrl ? (
                  <div
                    className={`relative overflow-hidden rounded-2xl border border-border bg-black/90 ${hasReactions ? "mb-3" : ""}`}
                    data-testid="chat-video-bubble"
                  >
                    {quoted && (
                      <div className="px-2 pt-2">
                        <ReplyQuote quote={quoted} mine={mine} onJump={onJumpToQuoted} />
                      </div>
                    )}
                    <video
                      src={mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="max-h-72 w-full max-w-[280px] rounded-2xl object-contain"
                    />
                    {msg.body ? (
                      <p className="px-3 py-1.5 text-xs text-pearl whitespace-pre-wrap break-words">
                        {msg.body}
                      </p>
                    ) : null}
                    <ReactionPill
                      reactions={reactions}
                      meId={meId}
                      mine={mine}
                      onToggle={onToggleReaction}
                    />
                  </div>
                ) : msg.kind === "voice" && mediaUrl ? (
                  <div className={`relative ${hasReactions ? "mb-3" : ""}`}>
                    {quoted && (
                      <div className="mb-1">
                        <ReplyQuote quote={quoted} mine={mine} onJump={onJumpToQuoted} />
                      </div>
                    )}
                    <VoiceBubble url={mediaUrl} durationMs={msg.duration_ms} mine={mine} />
                    <ReactionPill
                      reactions={reactions}
                      meId={meId}
                      mine={mine}
                      onToggle={onToggleReaction}
                    />
                  </div>
                ) : (
                  <div
                    className={`relative rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                      mine
                        ? "bg-gradient-emerald text-primary-foreground"
                        : "border border-border bg-card text-pearl"
                    } ${hasReactions ? "mb-3" : ""}`}
                  >
                    {quoted && <ReplyQuote quote={quoted} mine={mine} onJump={onJumpToQuoted} />}
                    <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                    <ReactionPill
                      reactions={reactions}
                      meId={meId}
                      mine={mine}
                      onToggle={onToggleReaction}
                    />
                  </div>
                )}
              </div>

              {!deleted && !readOnly && (
                <div className="relative">
                  <ReactTrigger onClick={onOpenPicker} />
                  <EmojiPicker open={pickerOpen} onClose={onClosePicker} onPick={onPickEmoji} />
                </div>
              )}
              {canDelete && !deleted && !readOnly && (
                <button
                  type="button"
                  onClick={onDelete}
                  className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card text-mist opacity-0 transition group-hover:opacity-100"
                  aria-label={t("chats.action.delete")}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>

            {mine ? (
              <div className="mt-1 flex items-center justify-end gap-1.5 text-[9px] uppercase tracking-[0.2em]">
                {msg.failed ? (
                  <span className="flex items-center gap-1 text-rose-400 normal-case tracking-normal">
                    <span className="text-[10px] font-medium">{t("chats.status.failed")}</span>
                    <span>·</span>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="inline-flex min-h-11 items-center px-1.5 text-[10px] font-semibold underline underline-offset-2 hover:text-rose-300 cursor-pointer"
                      >
                        {t("chats.status.tapRetry")}
                      </button>
                    )}
                  </span>
                ) : msg.deliveryUnknown ? (
                  <span className="flex items-center gap-1 text-amber-300 normal-case tracking-normal">
                    <span className="text-[10px] font-medium">{t("chats.status.deliveryUnknown")}</span>
                    <span>·</span>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="inline-flex min-h-11 items-center px-1.5 text-[10px] font-semibold underline underline-offset-2 hover:text-amber-200 cursor-pointer"
                      >
                        {t("chats.status.retrySafely")}
                      </button>
                    )}
                  </span>
                ) : msg.pending ? (
                  <span className="flex items-center gap-1 text-mist">
                    <Clock className="h-3 w-3 animate-pulse motion-reduce:animate-none" />
                    <span>{t("chats.status.sending")}</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-mist">
                    <span>
                      {new Date(msg.created_at).toLocaleTimeString(undefined, {
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </span>
                    <Check className="h-3 w-3 text-emerald-glow" />
                  </span>
                )}
              </div>
            ) : (
              <p
                className="mt-1 text-[9px] uppercase tracking-[0.2em] text-mist"
              >
                {new Date(msg.created_at).toLocaleTimeString(undefined, {
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                })}
              </p>
            )}

            {mine && readers.length > 0 && (
              <div className="mt-1 flex items-center justify-end gap-1 text-[9px] uppercase tracking-[0.2em] text-emerald-glow">
                <span>{t("chats.message.seen")}</span>
                <div className="flex -space-x-1.5">
                  {readers.slice(0, 4).map((r, idx) => (
                    <div
                      key={idx}
                      className="grid h-4 w-4 place-items-center rounded-full border border-background bg-emerald-core/40 text-[8px] font-bold text-emerald-glow"
                    >
                      {r.display_name?.[0]?.toUpperCase() ?? "?"}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </SwipeToReply>
  );
}
