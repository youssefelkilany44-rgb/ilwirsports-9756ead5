/**
 * InternalLinkGraph — reusable 4-quadrant block that cross-links
 * city ↔ clubs ↔ athletes ↔ sessions ↔ tournaments to reinforce the
 * discoverable ecosystem. Drop into any public detail page.
 */
import { Link } from "@tanstack/react-router";

export interface GraphItem {
  href: string;
  label: string;
  meta?: string;
}

interface Props {
  title?: string;
  clubs?: GraphItem[];
  athletes?: GraphItem[];
  sessions?: GraphItem[];
  tournaments?: GraphItem[];
  hubs?: { label: string; href: string }[];
}

export function InternalLinkGraph({
  title = "Explore the network",
  clubs = [],
  athletes = [],
  sessions = [],
  tournaments = [],
  hubs = [],
}: Props) {
  const quadrants: { heading: string; seeAll: string; items: GraphItem[] }[] = [
    { heading: "Clubs", seeAll: "/clubs", items: clubs },
    { heading: "Athletes", seeAll: "/discover", items: athletes },
    { heading: "Sessions", seeAll: "/discover", items: sessions },
    { heading: "Tournaments", seeAll: "/tournaments", items: tournaments },
  ];

  return (
    <section className="mt-12">
      <h2 className="font-display text-xl font-bold md:text-2xl">{title}</h2>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        {quadrants
          .filter((q) => q.items.length > 0)
          .map((q) => (
            <article
              key={q.heading}
              className="rounded-2xl border border-gold/20 bg-card/40 p-4 backdrop-blur-md"
            >
              <div className="flex items-baseline justify-between">
                <h3 className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold">
                  {q.heading}
                </h3>
                <a
                  href={q.seeAll}
                  className="text-[11px] uppercase tracking-wider text-mist underline-offset-4 hover:text-pearl hover:underline"
                >
                  See all
                </a>
              </div>
              <ul className="mt-3 space-y-2">
                {q.items.slice(0, 5).map((it) => (
                  <li key={it.href}>
                    <a
                      href={it.href}
                      className="flex items-baseline justify-between gap-3 text-sm text-pearl transition hover:text-gold"
                    >
                      <span className="truncate">{it.label}</span>
                      {it.meta && (
                        <span className="shrink-0 text-[11px] uppercase tracking-wider text-mist">
                          {it.meta}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </article>
          ))}
      </div>
      {hubs.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-2 text-[12px]">
          {hubs.map((h) => (
            <li key={h.href}>
              <a
                href={h.href}
                className="inline-flex items-center rounded-full border border-gold/20 bg-card/40 px-3 py-1.5 text-pearl backdrop-blur-md transition hover:border-gold/40"
              >
                {h.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Convenience builder so consumers don't repeat formatting glue. */
export function buildGraphHubs(extra: { label: string; href: string }[] = []) {
  return [
    { label: "Discover sessions", href: "/discover" },
    { label: "All clubs", href: "/clubs" },
    { label: "All tournaments", href: "/tournaments" },
    { label: "Sports guides", href: "/blog" },
    { label: "Global markets", href: "/markets" },
    ...extra,
  ];
}

// Re-export Link to discourage accidental react-router-dom usage in consumers.
export { Link };
