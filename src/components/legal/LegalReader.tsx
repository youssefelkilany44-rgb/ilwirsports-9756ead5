/**
 * LegalReader — cinematic AMOLED legal document shell.
 *
 * Used by /terms, /privacy, /guidelines. Renders:
 *  - AMOLED background with emerald + gold glow accents
 *  - Reading progress bar driven by scroll position
 *  - Floating section anchors (desktop) + sticky header (mobile)
 *  - Estimated reading time
 *  - Print-to-PDF button (uses the browser print dialog, no extra deps)
 *  - Company attribution band at the bottom
 *
 * Sections are passed in as data so the same component handles every doc.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Download, Clock } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { COMPANY } from "@/lib/legal-versions";
import { track } from "@/lib/analytics";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export type LegalSection = {
  id: string;
  title: string;
  body: React.ReactNode;
};

interface LegalReaderProps {
  eyebrow: string;
  title: string;
  version: string;
  updated: string;
  intro?: React.ReactNode;
  sections: LegalSection[];
  /** Analytics doc key (terms | privacy | guidelines). */
  docKey: string;
}

const WORDS_PER_MIN = 220;

function countWords(node: React.ReactNode): number {
  if (node == null || typeof node === "boolean") return 0;
  if (typeof node === "string" || typeof node === "number") {
    return String(node).trim().split(/\s+/).filter(Boolean).length;
  }
  if (Array.isArray(node)) return node.reduce((a, n) => a + countWords(n), 0);
  if (typeof node === "object" && "props" in (node as any)) {
    return countWords((node as any).props?.children);
  }
  return 0;
}

export function LegalReader({
  eyebrow,
  title,
  version,
  updated,
  intro,
  sections,
  docKey,
}: LegalReaderProps) {
  const { t, locale } = useI18n();
  const [progress, setProgress] = useState(0);
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "");
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Titles alone are enough for a stable estimate. Walking React element trees
  // for body text is a hydration hazard (server/client element shapes can differ
  // enough to change the word count and trip React #418 on text nodes).
  const minutes = useMemo(() => {
    const total = sections.reduce((a, s) => a + countWords(s.title) + 40, 0);
    return Math.max(1, Math.round(total / WORDS_PER_MIN));
  }, [sections]);

  useEffect(() => {
    track("legal.doc_viewed", { doc: docKey, version });
    // analytics-only effect; safe to depend on stable identifiers
  }, [docKey, version]);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const scrolled = h.scrollTop;
      const max = h.scrollHeight - h.clientHeight;
      setProgress(max > 0 ? Math.min(100, (scrolled / max) * 100) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActiveId(visible.target.id);
      },
      { rootMargin: "-30% 0px -55% 0px", threshold: [0, 0.25, 0.6, 1] },
    );
    sections.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [sections]);

  return (
    <div className="relative min-h-dvh bg-background text-pearl">
      {/* AMOLED glow backdrop */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(circle at 20% -10%, oklch(0.42 0.12 160 / 0.18), transparent 55%), radial-gradient(circle at 90% 10%, oklch(0.78 0.15 92 / 0.10), transparent 50%), #000",
        }}
      />

      {/* Progress bar */}
      <div aria-hidden className="fixed inset-x-0 top-0 z-50 h-[2px] bg-transparent">
        <div
          className="h-full transition-[width] duration-150"
          style={{
            width: `${progress}%`,
            background: "linear-gradient(90deg, oklch(0.42 0.12 160), oklch(0.78 0.15 92))",
            boxShadow: "0 0 12px oklch(0.78 0.15 92 / 0.6)",
          }}
        />
      </div>

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-5 py-10 lg:grid-cols-[1fr_240px] lg:px-8 lg:py-16">
        <main ref={containerRef} className="min-w-0">
          {/* Was a hardcoded link to /settings/support, which threw guests who
              landed here from search or the footer into an authed settings
              screen. BackButton honours the real referrer and falls back Home. */}
          <BackButton fallbackTo="/" label={t("lg.home")} className="-ml-1" />

          <div className="mt-5 flex items-center gap-2 text-emerald-glow">
            <DiamondIcon className="h-3.5 w-3.5" />
            <p className="text-[10px] font-bold uppercase tracking-[0.35em]">{eyebrow}</p>
          </div>

          <h1 className="mt-3 font-display text-4xl font-bold leading-tight text-pearl sm:text-5xl">
            {title}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] uppercase tracking-[0.25em] text-mist">
            <span>{t("lg.version", { v: version })}</span>
            <span aria-hidden>·</span>
            <span>{t("lg.updated", { d: updated })}</span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1.5" suppressHydrationWarning>
              <Clock className="h-3 w-3" />{t("lg.read", { n: minutes })}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              track("legal.doc_print", { doc: docKey });
              window.print();
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-full border border-emerald-core/30 bg-card/60 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.25em] text-pearl backdrop-blur transition hover:border-emerald-glow/60 hover:bg-card"
          >
            <Download className="h-3.5 w-3.5" />
            {t("lg.pdf")}
          </button>

          {locale !== "en" && (
            <p
              role="note"
              data-testid="legal-translation-pending"
              className="mt-6 rounded-xl border border-gold/30 bg-gold/5 px-4 py-3 text-xs leading-relaxed text-pearl"
            >
              {t("lg.pending")}
            </p>
          )}

          {intro && (
            <div className="mt-8 rounded-2xl border border-emerald-core/20 bg-card/40 p-5 text-sm leading-relaxed text-mist backdrop-blur">
              {intro}
            </div>
          )}

          <div className="mt-10 space-y-12">
            {sections.map((s, i) => (
              <section
                key={s.id}
                id={s.id}
                className="scroll-mt-24 border-l border-emerald-core/15 pl-5 transition-colors"
              >
                <div className="flex items-baseline gap-3">
                  <span className="font-display text-xs font-semibold uppercase tracking-[0.3em] text-gold">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h2 className="font-display text-xl font-bold text-pearl sm:text-2xl">
                    {s.title}
                  </h2>
                </div>
                <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-mist">{s.body}</div>
              </section>
            ))}
          </div>

          {/* Company attribution band */}
          <div className="mt-16 overflow-hidden rounded-2xl border border-gold/20 bg-gradient-to-br from-card/80 to-background p-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-gold">
              {t("lg.operated")}
            </p>
            <p className="mt-2 font-display text-lg font-bold text-pearl">{COMPANY.legalName}</p>
            <p className="mt-1 text-xs text-mist">{COMPANY.ownership}</p>
            <p className="mt-4 text-[10px] uppercase tracking-[0.3em] text-mist">
              {t("lg.sponsors")} · {COMPANY.sponsors.join(" · ")}
            </p>
            <p className="mt-3 text-[10px] uppercase tracking-[0.3em] text-mist">
              {COMPANY.copyright}
            </p>
          </div>
        </main>

        {/* Floating anchors (desktop) */}
        <aside className="hidden lg:block">
          <nav
            aria-label={t("lg.docSections")}
            className="sticky top-24 rounded-2xl border border-border bg-card/40 p-4 backdrop-blur"
          >
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
              {t("lg.onPage")}
            </p>
            <ol className="mt-3 space-y-1">
              {sections.map((s, i) => {
                const active = s.id === activeId;
                return (
                  <li key={s.id}>
                    <a
                      href={`#${s.id}`}
                      className={`block rounded-lg px-2 py-1.5 text-[12px] leading-snug transition ${
                        active
                          ? "bg-emerald-core/15 text-pearl"
                          : "text-mist hover:bg-card hover:text-pearl"
                      }`}
                    >
                      <span className="mr-2 text-[10px] text-gold">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      {s.title}
                    </a>
                  </li>
                );
              })}
            </ol>
          </nav>
        </aside>
      </div>
    </div>
  );
}
