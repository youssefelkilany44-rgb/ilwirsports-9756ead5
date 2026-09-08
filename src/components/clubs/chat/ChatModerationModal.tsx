import React, { useState, useEffect, useRef } from "react";
import { X, AlertTriangle, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type ModerationActionType = "delete" | "mute" | "report";

export interface ChatModerationModalProps {
  open: boolean;
  onClose: () => void;
  actionType: ModerationActionType;
  clubId: string;
  messageId?: string;
  targetUserId?: string;
  targetUserName?: string;
  onConfirm: (params: {
    actionType: ModerationActionType;
    reason: string;
    durationMinutes?: number;
  }) => Promise<void>;
}

export function ChatModerationModal({
  open,
  onClose,
  actionType,
  clubId,
  messageId,
  targetUserId,
  targetUserName,
  onConfirm,
}: ChatModerationModalProps) {
  const { t } = useI18n();
  const [reason, setReason] = useState("");
  const [durationMinutes, setDurationMinutes] = useState(60); // default 1 hour
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
      setBusy(false);
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  }, [open]);

  // Handle escape key + Tab focus trap + opener restore
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const dialog = modalRef.current;
      if (!dialog) return;
      const focusables = dialog.querySelectorAll<HTMLElement>(
        'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      opener?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  const title =
    actionType === "delete"
      ? t("club.chat.delete")
      : actionType === "mute"
      ? t("club.chat.mute")
      : t("club.chat.report");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Please provide a reason.");
      return;
    }
    try {
      setBusy(true);
      setError(null);
      await onConfirm({
        actionType,
        reason: reason.trim(),
        durationMinutes: actionType === "mute" ? durationMinutes : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mod-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm"
      data-testid="chat-moderation-modal"
    >
      <div
        ref={modalRef}
        className="relative w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-400" />
            <h2 id="mod-modal-title" className="text-lg font-bold text-pearl">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="grid h-8 w-8 place-items-center rounded-full text-mist hover:bg-white/10 hover:text-pearl"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {targetUserName && (
          <p className="text-xs text-mist">
            Target user: <span className="font-semibold text-pearl">{targetUserName}</span>
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {actionType === "mute" && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-mist">
                Duration
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: "1 hour", value: 60 },
                  { label: "24 hours", value: 1440 },
                  { label: "7 days", value: 10080 },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDurationMinutes(opt.value)}
                    className={cn(
                      "rounded-xl py-2 text-xs font-semibold uppercase tracking-wider transition",
                      durationMinutes === opt.value
                        ? "bg-amber-400/20 text-amber-300 border border-amber-400/50"
                        : "bg-background border border-border text-mist hover:text-pearl"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="mod-reason"
              className="text-xs font-semibold uppercase tracking-wider text-mist"
            >
              Reason (Required)
            </label>
            <textarea
              id="mod-reason"
              ref={textareaRef}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Provide a clear rationale for this moderation action..."
              className="w-full rounded-xl border border-border bg-background p-3 text-sm text-pearl placeholder:text-mist outline-none focus:border-emerald-glow/60"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-400" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-mist hover:bg-white/5 hover:text-pearl min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !reason.trim()}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider min-h-[44px] transition active:scale-95",
                actionType === "report"
                  ? "bg-amber-500 text-onyx hover:bg-amber-400"
                  : "bg-rose-500 text-white hover:bg-rose-600",
                (!reason.trim() || busy) && "opacity-50 cursor-not-allowed"
              )}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm {title}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
