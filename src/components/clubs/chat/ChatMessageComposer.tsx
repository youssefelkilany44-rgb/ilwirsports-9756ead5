import React, { useState, useRef, useEffect } from "react";
import { Send, Loader2, Smile } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const QUICK_CHAT_EMOJIS = ["🔥", "⚽", "🤲", "👏", "💪", "❤️", "😂", "🕌", "🏆", "👍"] as const;

export interface ChatMessageComposerProps {
  onSend: (body: string) => Promise<void>;
  isSending?: boolean;
  isMuted?: boolean;
  mutedUntil?: string | null;
  className?: string;
}

export function ChatMessageComposer({
  onSend,
  isSending = false,
  isMuted = false,
  mutedUntil = null,
  className,
}: ChatMessageComposerProps) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Auto-grow textarea up to 120px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  const charCount = text.length;
  const isNearLimit = charCount >= 1900;
  const isOverLimit = charCount > 2000;
  const canSend = text.trim().length > 0 && !isOverLimit && !isSending && !isMuted;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (canSend) void handleSubmit();
    }
  };

  const handleSubmit = async (retryBody?: string) => {
    const bodyToSend = (retryBody ?? text).trim();
    if (!bodyToSend || isOverLimit || isSending || isMuted) return;
    // Clear the input immediately for responsiveness, but KEEP the body in
    // scope: on failure it is restored into a failed state with retry —
    // never silently lost (session-chat parity).
    setText("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    setFailedText(null);
    setSendError(null);
    try {
      await onSend(bodyToSend);
    } catch (e: any) {
      setFailedText(bodyToSend);
      setSendError(e?.message ?? "Send failed");
    }
  };

  const handleRetry = () => {
    if (failedText) void handleSubmit(failedText);
  };

  const handleDiscardFailed = () => {
    setFailedText(null);
    setSendError(null);
  };

  const formattedMuteTime = mutedUntil
    ? new Date(mutedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : "";

  return (
    <div
      className={cn(
        "relative rounded-2xl border border-border/70 bg-card/80 p-2.5 backdrop-blur-md transition-shadow focus-within:border-emerald-glow/60 focus-within:shadow-[0_0_20px_-6px_color-mix(in_oklab,var(--emerald-glow)_40%,transparent)]",
        className
      )}
      data-testid="chat-message-composer"
    >
      {isMuted ? (
        <div
          className="flex min-h-[44px] items-center justify-center rounded-xl bg-amber-500/10 px-4 py-2 text-xs font-semibold text-amber-300"
          data-testid="chat-muted-banner"
          role="status"
        >
          {t("club.chat.mutedNotice", { time: formattedMuteTime })}
        </div>
      ) : (
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isSending || isMuted}
            placeholder={t("club.chat.placeholder")}
            aria-label={t("club.chat.placeholder")}
            maxLength={2050}
            className="flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-pearl placeholder:text-mist focus:outline-none max-h-[120px] min-h-[40px]"
          />

          <div className="flex shrink-0 items-center gap-2 pb-0.5">
            {charCount > 0 && (
              <span
                data-testid="chat-char-counter"
                className={cn(
                  "font-mono text-[10px] tracking-wider transition-colors",
                  isOverLimit
                    ? "font-bold text-rose-400"
                    : isNearLimit
                    ? "font-semibold text-amber-400"
                    : "text-mist"
                )}
              >
                {charCount}/2000
              </span>
            )}

            <button
              type="button"
              onClick={() => setEmojiOpen((o) => !o)}
              disabled={isMuted}
              aria-label="Toggle emoji picker"
              data-testid="chat-emoji-picker-btn"
              className={cn(
                "grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl border border-border/60 bg-card/60 text-mist transition hover:text-pearl",
                emojiOpen && "border-emerald-glow/50 text-emerald-glow",
              )}
            >
              <Smile className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={!canSend}
              aria-label={t("club.chat.send")}
              data-testid="chat-send-btn"
              className={cn(
                "grid h-11 w-11 min-h-[44px] min-w-[44px] place-items-center rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow active:scale-95",
                canSend
                  ? "bg-gradient-emerald text-onyx shadow-md hover:brightness-110"
                  : "bg-pearl/10 text-mist/80 cursor-not-allowed"
              )}
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin text-onyx" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      )}
      {emojiOpen && !isMuted && (
        <div
          data-testid="chat-emoji-tray"
          className="mt-2 flex flex-wrap items-center gap-1.5 rounded-2xl border border-border/70 bg-card/90 p-2"
        >
          {QUICK_CHAT_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                setText((prev) => `${prev}${em}`);
                textareaRef.current?.focus();
              }}
              className="grid h-10 w-10 place-items-center rounded-xl text-lg transition hover:bg-emerald-core/15 active:scale-95"
            >
              {em}
            </button>
          ))}
        </div>
      )}
      {failedText !== null && (
        <div
          role="alert"
          data-testid="chat-send-failed"
          className="mt-2 flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px]"
        >
          <p className="min-w-0 flex-1 truncate text-rose-200">
            Not delivered{sendError ? ` — ${sendError}` : ""}. Your text is preserved.
          </p>
          <button
            type="button"
            onClick={handleRetry}
            disabled={isSending || isMuted}
            data-testid="chat-retry-btn"
            className="shrink-0 rounded-full bg-pearl px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-onyx disabled:opacity-50"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={handleDiscardFailed}
            data-testid="chat-discard-btn"
            aria-label="Discard unsent message"
            className="shrink-0 rounded-full border border-border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
          >
            Discard
          </button>
        </div>
      )}
    </div>
  );
}
