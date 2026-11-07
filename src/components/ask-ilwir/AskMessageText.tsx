/** Trusted conversation actions; unverified URLs remain plain text. */
import { useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { trustedAskUrl } from "@/lib/ask-ilwir/trusted-link";

const POSSIBLE_URL = /https?:\/\/[^\s<>"'`]+/g;

export function AskMessageText({
  text,
  onNavigate,
}: {
  text: string;
  onNavigate?: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState<"copied" | "unavailable" | null>(null);
  const match = [...text.matchAll(POSSIBLE_URL)].find((m) => trustedAskUrl(m[0]) !== null);
  const url = match ? trustedAskUrl(match[0]) : null;

  if (!url || match?.index === undefined) {
    return <p className="whitespace-pre-wrap break-words">{text}</p>;
  }

  const prefix = text.slice(0, match.index).replace(/\s*tap here:\s*$/i, ":").trim();
  const suffix = text.slice(match.index + match[0].length);
  const walkthrough = new URL(url).pathname.startsWith("/deep/walkthrough/");
  const linkLabel = walkthrough ? "Open walkthrough" : "Open in ILWIR";

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("unavailable");
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      {prefix ? <p className="whitespace-pre-wrap break-words">{prefix}</p> : null}
      <div className="flex flex-wrap items-center gap-2" data-testid="ask-internal-link">
        <a
          href={url}
          onClick={onNavigate}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-300/40 bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-100 shadow-sm hover:bg-emerald-500/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          aria-label={linkLabel}
        >
          {linkLabel} <ArrowUpRight className="h-4 w-4" aria-hidden />
        </a>
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          aria-label="Copy link"
        >
          {copyStatus === "copied" ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          Copy link
        </button>
      </div>
      {copyStatus && (
        <span role="status" className="block text-[11px] text-emerald-200">
          {copyStatus === "copied" ? "Link copied" : "Copy unavailable — open the link instead"}
        </span>
      )}
      {suffix.trim() ? <p className="whitespace-pre-wrap break-words">{suffix.trim()}</p> : null}
    </div>
  );
}
