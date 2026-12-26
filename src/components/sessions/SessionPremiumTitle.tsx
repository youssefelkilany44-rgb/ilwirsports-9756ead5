/**
 * The premium editorial title block for a session.
 *
 * Extracted from the review page's public story reader so the session page and
 * the review page render the same block rather than two lookalikes. `dir="auto"`
 * keeps a Latin session name readable when the page is Arabic or Urdu.
 */
import { useEffect } from "react";
import { BookOpen } from "lucide-react";

export function SessionPremiumTitle({ title, className = "" }: { title: string; className?: string }) {
  return (
    <header className={`space-y-3 ${className}`.trim()}>
      <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
        <BookOpen className="h-4 w-4" aria-hidden /> The ILWIR matchday journal
      </p>
      <h2 dir="auto" className="font-display text-3xl font-bold leading-tight tracking-tight text-pearl sm:text-5xl">
        {title}
      </h2>
    </header>
  );
}

/**
 * Puts the session name into the document title and og:title while the page is
 * mounted, so the tab, history and share previews carry the real session name
 * instead of a generic string.
 */
export function useSessionDocumentTitle(title: string | null | undefined, suffix: string) {
  useEffect(() => {
    if (!title || typeof document === "undefined") return;
    const previousTitle = document.title;
    let og = document.querySelector('meta[property="og:title"]');
    const createdOg = !og;
    const previousOg = og?.getAttribute("content") ?? null;
    if (!og) {
      og = document.createElement("meta");
      og.setAttribute("property", "og:title");
      document.head.appendChild(og);
    }
    const appliedTitle = `${title} · ${suffix} — ILWIR SPORTS`;
    document.title = appliedTitle;
    og.setAttribute("content", `${title} · ${suffix}`);
    return () => {
      // Only undo our own title. On SPA navigation the next route's head has
      // already set the new document.title; restoring a captured value here
      // would put the previous page's title back (stale tab title).
      if (document.title === appliedTitle) document.title = previousTitle;
      if (createdOg) og?.remove();
      else if (og && previousOg !== null) og.setAttribute("content", previousOg);
    };
  }, [title, suffix]);
}
