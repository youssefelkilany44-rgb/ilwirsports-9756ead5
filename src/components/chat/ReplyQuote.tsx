/**
 * Inline quote rendered above a chat bubble's content when the message is
 * a reply. Also reused above the composer as the reply-preview strip.
 */
import { X } from "lucide-react";
import { userColor } from "./userColor";
import { useI18n } from "@/lib/i18n";

export type QuoteSource = {
  id: string;
  user_id: string;
  body: string | null;
  kind: "text" | "image" | "voice" | "system";
  authorName?: string | null;
};

function previewOf(
  q: QuoteSource,
  t: (key: string, params?: Record<string, string | number>) => string,
): string {
  if (q.kind === "image") return t("chats.message.photo");
  if (q.kind === "voice") return t("chats.message.voiceNote");
  if (q.kind === "system") return q.body ?? t("chats.message.system");
  return (q.body ?? "").slice(0, 120);
}

export function ReplyQuote({
  quote,
  mine,
  onJump,
}: {
  quote: QuoteSource;
  mine: boolean;
  onJump?: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onJump}
      className={`mb-1 block w-full rounded-lg border-l-2 px-2 py-1 text-left text-[11px] ${
        mine
          ? "border-white/70 bg-white/15 text-white/90"
          : "border-emerald-glow/70 bg-emerald-core/10 text-pearl"
      }`}
    >
      <p className={`truncate text-[10px] font-bold ${userColor(quote.user_id)}`}>
        {quote.authorName ?? t("chats.common.player")}
      </p>
      <p className="truncate opacity-90">{previewOf(quote, t)}</p>
    </button>
  );
}

export function ReplyPreviewStrip({
  quote,
  onCancel,
}: {
  quote: QuoteSource;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="mb-1.5 flex items-stretch gap-2 rounded-xl border border-emerald-glow/25 bg-onyx/90 px-2 py-1.5 backdrop-blur-md">
      <div className="w-0.5 shrink-0 rounded-full bg-emerald-glow/70" />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-[10px] font-bold ${userColor(quote.user_id)}`}>
          {t("chats.reply.replyingTo", { name: quote.authorName ?? t("chats.common.player") })}
        </p>
        <p className="truncate text-[11px] text-pearl/90">{previewOf(quote, t)}</p>
      </div>
      <button
        type="button"
        onClick={onCancel}
        className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-mist hover:text-pearl"
        aria-label={t("chats.reply.cancel")}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
