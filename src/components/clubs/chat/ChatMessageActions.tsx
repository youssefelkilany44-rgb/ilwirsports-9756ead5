import React, { useState, useRef, useEffect } from "react";
import { MoreVertical, Copy, Flag, Trash2, VolumeX, Check } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface ChatMessageActionsProps {
  messageId: string;
  messageBody: string;
  senderId?: string | null;
  senderName?: string | null;
  canModerate?: boolean;
  onOpenModeration: (action: "delete" | "mute" | "report", targetInfo: {
    messageId: string;
    targetUserId?: string;
    targetUserName?: string;
  }) => void;
}

export function ChatMessageActions({
  messageId,
  messageBody,
  senderId,
  senderName,
  canModerate = false,
  onOpenModeration,
}: ChatMessageActionsProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageBody);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard fallback
    }
    setOpen(false);
  };

  return (
    <div className="relative inline-block text-left" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Message options"
        aria-haspopup="menu"
        aria-expanded={open}
        className="grid h-8 w-8 min-h-[44px] min-w-[44px] place-items-center rounded-full text-mist/60 hover:text-pearl transition active:scale-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-pearl"
        data-testid={`msg-actions-${messageId}`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="menu"
          aria-orientation="vertical"
          className="absolute end-0 top-full mt-1 w-44 rounded-2xl border border-border bg-card/95 p-1 shadow-xl backdrop-blur-xl z-30 space-y-0.5"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleCopy}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-pearl hover:bg-white/10 min-h-[38px] transition"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-glow" />
                <span>{t("club.chat.copied")}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-mist" />
                <span>{t("club.chat.copy")}</span>
              </>
            )}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenModeration("report", {
                messageId,
                targetUserId: senderId ?? undefined,
                targetUserName: senderName ?? undefined,
              });
            }}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-400/10 min-h-[38px] transition"
          >
            <Flag className="h-3.5 w-3.5 text-amber-400" />
            <span>{t("club.chat.report")}</span>
          </button>

          {canModerate && (
            <>
              <div className="h-px bg-border/50 my-1" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onOpenModeration("delete", {
                    messageId,
                    targetUserId: senderId ?? undefined,
                    targetUserName: senderName ?? undefined,
                  });
                }}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10 min-h-[38px] transition"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" />
                <span>{t("club.chat.delete")}</span>
              </button>

              {senderId && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onOpenModeration("mute", {
                      messageId,
                      targetUserId: senderId,
                      targetUserName: senderName ?? undefined,
                    });
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-amber-400 hover:bg-amber-500/10 min-h-[38px] transition"
                >
                  <VolumeX className="h-3.5 w-3.5 text-amber-400" />
                  <span>{t("club.chat.mute")}</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
