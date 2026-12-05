/**
 * <LatestGuidesRail /> — cross-sport "latest guides" internal-link rail.
 * Static SSR markup (crawlable anchors), no client data, no motion.
 *
 * Rendered on sport hubs (recent guides from OTHER sports, since the hub's
 * own articles are already linked above it) and on the signed-out homepage
 * (recent guides overall). The point: every published, indexable guide is
 * reachable from high-traffic pages, not only same-sport surfaces and the
 * /blog index — the 2026-12 SEO review found most agent articles had no
 * incoming links from the homepage or hubs.
 */
import { Link } from "@tanstack/react-router";
import type { RecentArticleItem } from "@/lib/recent-articles.functions";

export function LatestGuidesRail({
  items,
  eyebrow,
  title,
}: {
  items: RecentArticleItem[];
  eyebrow: string;
  title: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="mt-10" aria-label={title}>
      <div className="text-[10px] font-bold uppercase tracking-[0.35em] text-gold">{eyebrow}</div>
      <h2 className="mt-2 font-display text-2xl font-semibold">{title}</h2>
      <ul className="mt-5 grid gap-3 sm:grid-cols-2">
        {items.map((a) => (
          <li key={a.slug} className="rounded-lg border border-border/60 bg-card/30 p-4">
            <Link
              to="/blog/$slug"
              params={{ slug: a.slug }}
              className="font-medium underline-offset-4 hover:underline"
            >
              {a.title}
            </Link>
            {a.excerpt && (
              <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{a.excerpt}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
