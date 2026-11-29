import * as React from "react";
import { Copy, Eye, Mail, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export interface OrderEmailComposerProps {
  open: boolean;
  onClose: () => void;
  orderId: string;
  customerEmail: string;
  customerName?: string | null;
  orderStatus?: string | null;
  totalDisplay?: string | null;
  onResendOfficialReceipt?: () => Promise<void>;
}

const TEMPLATES = [
  {
    id: "update",
    label: "Order Update",
    subject: (ref: string) => `Update on your ILWIR Sports Order #${ref}`,
    body: (name: string, ref: string, status: string, total: string) =>
      `Assalamu'alaikum ${name},\n\nHere is a quick update on your ILWIR Sports order #${ref} (${total}).\n\nCurrent status: ${status}.\n\nIf you have any questions about your items or delivery, reply directly to this message and our team will assist you.\n\nWarm regards,\nILWIR Sports Support`,
  },
  {
    id: "shipping",
    label: "Shipping & Tracking",
    subject: (ref: string) => `Shipping update for ILWIR Order #${ref}`,
    body: (name: string, ref: string, status: string) =>
      `Assalamu'alaikum ${name},\n\nYour ILWIR Sports order #${ref} is currently marked as "${status}".\n\nYou can view live fulfillment progress and tracking details anytime on your ILWIR Orders page.\n\nWarm regards,\nILWIR Sports Fulfillment Team`,
  },
  {
    id: "followup",
    label: "Support Follow-up",
    subject: (ref: string) => `Following up on ILWIR Order #${ref}`,
    body: (name: string, ref: string) =>
      `Assalamu'alaikum ${name},\n\nWe are checking in regarding your ILWIR Sports order #${ref} to make sure everything arrived in great condition.\n\nPlease let us know if we can help with sizing, digital access, or anything else.\n\nWarm regards,\nILWIR Sports Support`,
  },
] as const;

/**
 * R120-04 — In-app Order Email Composer (replaces personal mailto: links).
 * Pre-fills editable AI/template drafts with order context, offers a branded
 * ILWIR preview, and triggers audited official receipt dispatch or safe copy.
 */
export function OrderEmailComposerModal({
  open,
  onClose,
  orderId,
  customerEmail,
  customerName,
  orderStatus,
  totalDisplay,
  onResendOfficialReceipt,
}: OrderEmailComposerProps) {
  const shortRef = (orderId || "").slice(0, 8).toUpperCase();
  const safeName = customerName?.trim() || "Valued Member";
  const safeStatus = (orderStatus || "processing").replace(/_/g, " ");
  const safeTotal = totalDisplay || "ILWIR Store";

  const [subject, setSubject] = React.useState(() => TEMPLATES[0].subject(shortRef));
  const [body, setBody] = React.useState(() =>
    TEMPLATES[0].body(safeName, shortRef, safeStatus, safeTotal),
  );
  const [previewMode, setPreviewMode] = React.useState(false);
  const [sending, setSending] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setSubject(TEMPLATES[0].subject(shortRef));
    setBody(TEMPLATES[0].body(safeName, shortRef, safeStatus, safeTotal));
    setPreviewMode(false);
  }, [open, shortRef, safeName, safeStatus, safeTotal]);

  if (!open) return null;

  const applyTemplate = (idx: number) => {
    const tpl = TEMPLATES[idx];
    setSubject(tpl.subject(shortRef));
    setBody(tpl.body(safeName, shortRef, safeStatus, safeTotal));
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(`To: ${customerEmail}\nSubject: ${subject}\n\n${body}`);
      toast.success("Email draft copied for ILWIR official sender");
    } catch {
      toast.error("Could not copy draft to clipboard");
    }
  };

  const handleSendOfficialReceipt = async () => {
    if (!onResendOfficialReceipt) return;
    setSending(true);
    try {
      await onResendOfficialReceipt();
      toast.success(`Official ILWIR receipt email queued for ${customerEmail}`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to dispatch official email");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Compose order email for #${shortRef}`}
      data-testid="order-email-composer-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card text-pearl shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Mail className="size-4 text-emerald-glow" aria-hidden />
            <div>
              <h2 className="text-sm font-bold text-pearl">
                In-App Order Email · #{shortRef}
              </h2>
              <p className="text-[11px] text-mist">
                To: {customerEmail} · Verified ILWIR System Sender
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close email composer"
            className="grid size-8 place-items-center rounded-lg border border-border text-mist hover:text-pearl"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Quick Draft Templates */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold-ink">
                <Sparkles className="size-3" aria-hidden />
                Drafts:
              </span>
              {TEMPLATES.map((tpl, i) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(i)}
                  className="rounded-lg border border-border bg-obsidian/70 px-2.5 py-1 text-[11px] font-semibold text-pearl transition hover:border-emerald-glow/50"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPreviewMode((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                previewMode
                  ? "border-emerald-glow/50 bg-emerald-glow/15 text-pearl"
                  : "border-border text-mist hover:text-pearl",
              )}
            >
              <Eye className="size-3" aria-hidden />
              {previewMode ? "Edit" : "Preview"}
            </button>
          </div>

          {previewMode ? (
            <div
              data-testid="order-email-preview"
              className="space-y-3 rounded-xl border border-border bg-obsidian/60 p-4 text-xs"
            >
              <div className="border-b border-border/60 pb-2">
                <p className="text-[10px] font-bold tracking-widest text-gold-ink uppercase">
                  ILWIR SPORTS · Official Order Communication
                </p>
                <p className="mt-1 font-semibold text-pearl">{subject}</p>
              </div>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-pearl/90">
                {body}
              </pre>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-mist">Subject</span>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-border bg-obsidian/70 px-3 py-2 text-xs text-pearl focus:border-emerald-glow focus:outline-none"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-mist">Message</span>
                <textarea
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full rounded-xl border border-border bg-obsidian/70 px-3 py-2 text-xs leading-relaxed text-pearl focus:border-emerald-glow focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-obsidian/40 px-5 py-3">
          <button
            type="button"
            onClick={() => void handleCopyDraft()}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-pearl hover:border-gold/50"
          >
            <Copy className="size-3.5" aria-hidden />
            Copy draft
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-9 rounded-xl border border-border px-3 text-xs font-semibold text-mist hover:text-pearl"
            >
              Cancel
            </button>
            {onResendOfficialReceipt && (
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleSendOfficialReceipt()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Send className="size-3.5" aria-hidden />
                {sending ? "Sending…" : "Send Official Receipt"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
