import { useState } from "react";
import { ChevronDown, Info, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";

interface AdminTabGuideProps {
  title: string;
  summary: string;
  bullets?: string[];
  docsHref?: string;
  /** Persist collapsed state under this key (localStorage). */
  storageKey?: string;
  defaultOpen?: boolean;
}

/**
 * Collapsible, factual guidance card shown at the top of admin tabs.
 * 2-3 sentence summary + optional bullets + optional docs link.
 */
export function AdminTabGuide({
  title,
  summary,
  bullets,
  docsHref,
  storageKey,
  defaultOpen = true,
}: AdminTabGuideProps) {
  const initial = (() => {
    if (typeof window === "undefined" || !storageKey) return defaultOpen;
    const v = window.localStorage.getItem(`admin-tab-guide:${storageKey}`);
    return v == null ? defaultOpen : v === "1";
  })();
  const [open, setOpen] = useState(initial);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (typeof window !== "undefined" && storageKey) {
      window.localStorage.setItem(`admin-tab-guide:${storageKey}`, next ? "1" : "0");
    }
  };

  return (
    <section
      aria-label={`${title} — overview`}
      className="mb-4 rounded-xl border border-emerald-900/30 bg-emerald-950/30 text-emerald-100"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition hover:bg-emerald-500/5"
      >
        <Info className="h-4 w-4 shrink-0 text-emerald-300" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold tracking-tight text-emerald-50">{title}</p>
          {!open && (
            <p className="mt-0.5 line-clamp-1 text-xs text-emerald-200/60">{summary}</p>
          )}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-emerald-300/70 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div className="space-y-2 border-t border-emerald-900/30 px-4 py-3 text-sm text-emerald-100/80">
          <p>{summary}</p>
          {bullets && bullets.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs text-emerald-200/70">
              {bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
          {docsHref && (
            <a
              href={docsHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 hover:text-emerald-200"
            >
              Open documentation <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}
    </section>
  );
}

export default AdminTabGuide;
