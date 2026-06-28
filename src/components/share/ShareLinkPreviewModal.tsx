/**
 * ShareLinkPreviewModal — single reusable preview surface for ANY
 * branded / shareable URL. Shows the exact canonical ilwirsports.app
 * URL, lets the user copy it, opens it in a new tab, and runs the
 * client-side "Validate links" reachability probe before they present
 * a QR or share card to users.
 *
 * Always routes the displayed URL through `brandedUrl(...)` so it can
 * never drift from APP_ORIGIN — even when the caller passes a stale
 * absolute URL from a different host.
 */
import { useEffect, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  Clock,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { brandedUrl, validateBrandedUrl, type ValidateFailureKind } from "@/lib/routes";

type ValidationState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "ok"; code: number | null; kind?: ValidateFailureKind; reason?: string }
  | { status: "fail"; code: number | null; kind?: ValidateFailureKind; reason?: string };

export interface ShareLinkPreviewModalProps {
  open: boolean;
  onClose: () => void;
  /** Raw URL or path — normalized through brandedUrl() before display. */
  url: string;
  /** Short heading (e.g. "Live mirror QR"). */
  title?: string;
  /** Optional description / context line. */
  description?: string;
}

export function ShareLinkPreviewModal({
  open,
  onClose,
  url,
  title = "Share link preview",
  description,
}: ShareLinkPreviewModalProps) {
  const canonical = brandedUrl(url);
  const [copied, setCopied] = useState(false);
  const [validation, setValidation] = useState<ValidationState>({ status: "idle" });

  useEffect(() => {
    if (!open) {
      setCopied(false);
      setValidation({ status: "idle" });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(canonical);
      setCopied(true);
      toast.success("Link copied");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("Couldn't copy — long-press the URL to copy manually");
    }
  }

  async function handleValidate() {
    setValidation({ status: "checking" });
    const result = await validateBrandedUrl(canonical);
    if (result.ok) {
      setValidation({
        status: "ok",
        code: result.status,
        kind: result.kind,
        reason: result.reason,
      });
    } else {
      setValidation({
        status: "fail",
        code: result.status,
        kind: result.kind,
        reason: result.reason,
      });
    }
  }

  const failTitle = (kind?: ValidateFailureKind): string => {
    switch (kind) {
      case "timeout":
        return "Timed out";
      case "cors_blocked":
        return "CORS blocked HEAD probe";
      case "http_error":
        return "Server error";
      case "unreachable":
        return "Unreachable";
      case "fetch_unavailable":
        return "Can't validate here";
      default:
        return "Unreachable";
    }
  };

  const FailIcon = (kind?: ValidateFailureKind) => {
    switch (kind) {
      case "timeout":
        return <Clock className="h-3.5 w-3.5" aria-hidden />;
      case "unreachable":
      case "fetch_unavailable":
        return <WifiOff className="h-3.5 w-3.5" aria-hidden />;
      default:
        return <ShieldAlert className="h-3.5 w-3.5" aria-hidden />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] grid place-items-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0b0f10] p-5 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold">{title}</h3>
            {description ? (
              <p className="mt-1 text-xs text-white/60">{description}</p>
            ) : null}
          </div>
          <button
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-full border border-white/20 text-white/80 focus-visible:ring-2 focus-visible:ring-white/70"
            aria-label="Close preview"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div className="rounded-2xl border border-white/10 bg-black/40 p-3">
          <p className="text-[10px] uppercase tracking-wider text-white/40">
            Canonical URL
          </p>
          <p className="mt-1 break-all font-mono text-sm text-white">{canonical}</p>
        </div>

        <div className="mt-3 min-h-[44px]">
          {validation.status === "idle" && (
            <p className="text-xs text-white/50">
              Run "Validate" to confirm this link is reachable before sharing.
            </p>
          )}
          {validation.status === "checking" && (
            <p className="flex items-center gap-2 text-xs text-white/70">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              Checking reachability…
            </p>
          )}
          {validation.status === "ok" && validation.kind !== "cors_blocked" && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-xs text-emerald-300"
            >
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">
                  Reachable{validation.code ? ` · HTTP ${validation.code}` : ""}
                </p>
                <p className="mt-0.5 text-emerald-200/80">
                  Safe to share — the QR will open this page.
                </p>
              </div>
            </div>
          )}
          {validation.status === "ok" && validation.kind === "cors_blocked" && (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">Reachable · CORS blocked HEAD probe</p>
                <p className="mt-0.5 text-amber-100/80">
                  {validation.reason ??
                    "The server blocked our HEAD check, but the link is reachable. The QR will still work."}
                </p>
              </div>
            </div>
          )}
          {validation.status === "fail" && (
            <div
              role="alert"
              aria-live="assertive"
              className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-200"
            >
              <span className="mt-0.5 shrink-0 text-rose-300">
                {FailIcon(validation.kind)}
              </span>
              <div>
                <p className="font-semibold">
                  {failTitle(validation.kind)}
                  {validation.code ? ` · HTTP ${validation.code}` : ""}
                </p>
                <p className="mt-0.5 text-rose-100/80">
                  {validation.reason ??
                    "We couldn't confirm this link is reachable. Don't share the QR until it validates."}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            onClick={handleCopy}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full border border-white/20 px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white/70"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden /> Copied
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden /> Copy
              </>
            )}
          </button>
          <a
            href={canonical}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white/20 px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <ExternalLink className="h-4 w-4" aria-hidden /> Open
          </a>
          <button
            onClick={handleValidate}
            disabled={validation.status === "checking"}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-bold text-black disabled:opacity-60"
          >
            {validation.status === "checking" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ShieldCheck className="h-4 w-4" aria-hidden />
            )}
            Validate
          </button>
        </div>
      </div>
    </div>
  );
}

export default ShareLinkPreviewModal;
