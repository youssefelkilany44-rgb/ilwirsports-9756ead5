import * as React from "react";
import { BookOpen, Download, Minus, Plus, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ReaderTheme = "night" | "sepia" | "paper";

export interface DigitalReaderItem {
  title: string;
  digitalType?: string;
  previewUrl: string;
  downloadUrl?: string;
}

const ALLOWED_READER_TYPES = new Set([
  "pdf",
  "ebook",
  "photo_pack",
  "template",
  "preset",
  "bundle",
]);

export function isSafeReaderUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/api/store/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && !trimmed.toLowerCase().includes("javascript:");
  } catch {
    return false;
  }
}

export function canPreviewInDigitalReader(
  digitalType: string | undefined,
  url: string | null | undefined,
): boolean {
  if (!isSafeReaderUrl(url)) return false;
  const normalized = (digitalType ?? "pdf").toLowerCase();
  return ALLOWED_READER_TYPES.has(normalized);
}

const THEME_STYLES: Record<ReaderTheme, { shell: string; bar: string; surface: string; ink: string }> = {
  night: {
    shell: "bg-[#0d1110] text-pearl border-white/15",
    bar: "bg-[#131917] border-white/10 text-pearl",
    surface: "bg-[#111615]",
    ink: "text-pearl",
  },
  sepia: {
    shell: "bg-[#f4ecd8] text-[#2b2116] border-[#d8c7a3]",
    bar: "bg-[#ede1c5] border-[#d8c7a3] text-[#2b2116]",
    surface: "bg-[#fbf6e9]",
    ink: "text-[#2b2116]",
  },
  paper: {
    shell: "bg-white text-[#14171a] border-slate-200",
    bar: "bg-slate-50 border-slate-200 text-[#14171a]",
    surface: "bg-white",
    ink: "text-[#14171a]",
  },
};

export interface DigitalReaderModalProps {
  item: DigitalReaderItem | null;
  onClose: () => void;
}

/**
 * R119-01 — Kindle-inspired safe in-app digital reader.
 * Provides distraction-free reading (Night / Sepia / Paper themes + zoom)
 * over allowlisted preview URLs without consuming one-use download tickets.
 */
export function DigitalReaderModal({ item, onClose }: DigitalReaderModalProps) {
  const [theme, setTheme] = React.useState<ReaderTheme>("sepia");
  const [zoom, setZoom] = React.useState(100);

  React.useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, onClose]);

  if (!item || !isSafeReaderUrl(item.previewUrl)) return null;

  const t = THEME_STYLES[theme];
  const isImage =
    /\.(png|jpe?g|webp|gif)(\?|$)/i.test(item.previewUrl) ||
    item.digitalType === "photo_pack";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Reading ${item.title}`}
      data-testid="digital-reader-modal"
      className="fixed inset-0 z-[130] flex flex-col bg-black/80 backdrop-blur-sm sm:p-4"
    >
      <div
        className={cn(
          "mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden border shadow-2xl sm:rounded-2xl",
          t.shell,
        )}
      >
        {/* Kindle-style Reader Header */}
        <header className={cn("flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3", t.bar)}>
          <div className="flex min-w-0 items-center gap-2.5">
            <BookOpen className="size-4 shrink-0 text-emerald-500" aria-hidden />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{item.title}</p>
              <p className="flex items-center gap-1 text-[11px] opacity-75">
                <ShieldCheck className="size-3 shrink-0" aria-hidden />
                Safe in-app reader · Does not use download quota
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Theme switcher */}
            <div
              role="group"
              aria-label="Reader theme"
              className="inline-flex rounded-lg border border-current/15 p-0.5 text-[11px] font-semibold"
            >
              {(["night", "sepia", "paper"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  data-testid={`reader-theme-${m}`}
                  aria-pressed={theme === m}
                  onClick={() => setTheme(m)}
                  className={cn(
                    "min-h-8 rounded-md px-2.5 capitalize transition",
                    theme === m ? "bg-emerald-600 text-white" : "opacity-75 hover:opacity-100",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Zoom controls */}
            <div className="inline-flex items-center gap-1 rounded-lg border border-current/15 px-1.5 py-0.5 text-xs">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(75, z - 15))}
                className="grid size-7 place-items-center rounded hover:bg-current/10"
              >
                <Minus className="size-3.5" />
              </button>
              <span className="min-w-[38px] text-center font-mono text-[11px] tabular-nums">
                {zoom}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(160, z + 15))}
                className="grid size-7 place-items-center rounded hover:bg-current/10"
              >
                <Plus className="size-3.5" />
              </button>
            </div>

            {item.downloadUrl && (
              <a
                href={item.downloadUrl}
                download
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <Download className="size-3.5" />
                Save
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close reader"
              className="grid size-9 place-items-center rounded-lg border border-current/15 hover:bg-current/10"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>

        {/* Sandboxed Reader Viewport */}
        <div className={cn("relative flex-1 overflow-auto p-3 sm:p-5", t.surface)}>
          {isImage ? (
            <div className="flex min-h-full items-center justify-center">
              <img
                src={item.previewUrl}
                alt={item.title}
                style={{ width: `${zoom}%`, maxWidth: "none" }}
                className="rounded-lg shadow-lg"
              />
            </div>
          ) : (
            <iframe
              title={`Preview of ${item.title}`}
              src={`${item.previewUrl}${item.previewUrl.includes("#") ? "" : "#toolbar=0&navpanes=0"}`}
              sandbox="allow-same-origin"
              style={{ transform: `scale(${zoom / 100})`, transformOrigin: "top center" }}
              className="h-full min-h-[70vh] w-full rounded-xl border border-current/10 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
