/**
 * FR-015 "You're in" sheet and the Host-tools "Share lineup" button.
 *
 * Share to WhatsApp opens the `whatsapp://send` link with the list as its text.
 * Open the group copies the list first, then opens the chat.whatsapp.com link.
 * WhatsApp group links cannot carry pre-filled text, so the copy is the only way
 * the list reaches the group. The group button is hidden without a valid link.
 *
 * Only display names and the tick label reach this sheet. No phone, email or
 * payment reference is ever passed in.
 */
import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TickResult } from "@/lib/lineup/payment-tick";
import { openWhatsAppShare } from "@/lib/external-open";
import { useI18n } from "@/lib/i18n";

const GROUP_LINK_RE = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,}$/;

/** True only for a WhatsApp group invite link. Anything else hides the group button. */
export function isWhatsAppGroupUrl(url: string | null | undefined): url is string {
  return typeof url === "string" && GROUP_LINK_RE.test(url);
}

/** Copies text to the clipboard. Resolves false on any failure, never throws. */
export async function copyLineupText(text: string): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const btnBase =
  "min-h-11 w-full rounded-xl border px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow motion-reduce:transition-none";

type Props = {
  sessionTitle: string;
  spotLabel: string;
  tick: TickResult;
  /** The plain-text lineup list from buildWhatsAppListText. */
  shareText: string;
  /** chat.whatsapp.com group link, or null when the host has not set one. */
  groupUrl: string | null;
  onClose: () => void;
};

export function YoureInSheet({
  sessionTitle,
  spotLabel,
  tick,
  shareText,
  groupUrl,
  onClose,
}: Props) {
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const showGroup = isWhatsAppGroupUrl(groupUrl);
  const { t } = useI18n();

  function shareToWhatsApp() {
    openWhatsAppShare(shareText, { context: "session_lineup_joined" });
  }

  async function openGroup() {
    if (!isWhatsAppGroupUrl(groupUrl) || busy) return;
    setBusy(true);
    try {
      // The link opens in the original click gesture. Copy independently so
      // clipboard permission cannot prevent or delay the group handoff.
      const copied = await copyLineupText(shareText);
      setStatus(copied ? t("sessions.lineup.youreIn.copied") : t("sessions.lineup.youreIn.copyFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[88dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("sessions.lineup.youreIn.title")}</DialogTitle>
          <DialogDescription>
            {sessionTitle} · {spotLabel}
          </DialogDescription>
        </DialogHeader>

        {tick && (
          <p className="text-sm text-pearl">
            <span aria-hidden="true">{tick.symbol}</span> {tick.label}
          </p>
        )}

        <div className="grid gap-2">
          <button
            type="button"
            onClick={shareToWhatsApp}
            className={`${btnBase} border-emerald-core bg-emerald-core/15 text-emerald-glow`}
          >
            {t("sessions.lineup.youreIn.share")}
          </button>
          {showGroup && (
            <a
              href={groupUrl ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void openGroup()}
              className={`${btnBase} inline-flex items-center justify-center border-border bg-card text-pearl`}
            >
              {t("sessions.lineup.youreIn.openGroup")}
            </a>
          )}
        </div>

        <p role="status" aria-live="polite" className="min-h-5 text-xs text-mist">
          {status}
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** Host tools: copies the lineup list, then opens WhatsApp with it. */
export function ShareLineupButton({ shareText }: { shareText: string }) {
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();

  async function onClick() {
    if (busy) return;
    setBusy(true);
    try {
      openWhatsAppShare(shareText, { context: "session_lineup_host" });
      const copied = await copyLineupText(shareText);
      if (copied) toast.success(t("sessions.lineup.listCopied"));
      else toast.message(t("sessions.lineup.shareCopyFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void onClick()}
      disabled={busy}
      className={`${btnBase} border-border bg-card text-pearl disabled:opacity-60`}
    >
      {t("sessions.lineup.shareList")}
    </button>
  );
}
