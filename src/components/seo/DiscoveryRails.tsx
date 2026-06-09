/**
 * DiscoveryRails — SEO-first crawlable internal-link block mounted on
 * public pages (sports/country/city/club/session/article/author). Every
 * link is a TanStack `<Link>` so it ships in the SSR HTML for crawlers
 * AND benefits from client-side preloading for humans.
 *
 * ILWIR aesthetic: obsidian black surfaces, emerald accents, gold
 * eyebrow labels. Static — no ambient animation (per motion policy).
 */
import { Link } from "@tanstack/react-router";
import type { DiscoveryRailsPayload, RailLink } from "@/lib/discovery-rails.functions";

interface RailDef {
  key: keyof DiscoveryRailsPayload;
  eyebrow: string;
  title: string;
}

const RAILS: RailDef[] = [
  { key: "upcomingSessions", eyebrow: "LIVE NOW", title: "Upcoming sessions" },
  { key: "trendingClubs", eyebrow: "CLUBS GROWING FAST", title: "Trending clubs" },
  { key: "trendingSports", eyebrow: "TRENDING IN YOUR SPORT", title: "Trending sports" },
  { key: "relatedSports", eyebrow: "EXPLORE ANOTHER SPORT", title: "Related sports" },
  { key: "popularCities", eyebrow: "SPORTS NEAR YOU", title: "Popular cities" },
  { key: "popularCountries", eyebrow: "POPULAR THIS WEEK", title: "Popular countries" },
  { key: "recentArticles", eyebrow: "ILWIR INSIGHTS", title: "Related articles" },
  { key: "recentlyPublished", eyebrow: "ILWIR INSIGHTS", title: "Recently published" },
  { key: "aroundTheWorld", eyebrow: "AROUND THE WORLD", title: "Around the world" },
];

function RailCard({ item }: { item: RailLink }) {
  return (
    <Link
      to={item.href}
      className="group block rounded-2xl border border-gold/20 bg-card/40 p-4 transition-colors hover:border-gold/40 hover:bg-card/70"
    >
      <div className="line-clamp-2 font-semibold text-foreground group-hover:text-gold">
        {item.label}
      </div>
      {item.meta && (
        <div className="mt-1 line-clamp-1 text-xs text-muted-foreground">
          {item.meta}
        </div>
      )}
    </Link>
  );
}

export function DiscoveryRails({
  rails,
  heading = "DISCOVER MORE",
}: {
  rails: DiscoveryRailsPayload | null | undefined;
  heading?: string;
}) {
  if (!rails) return null;
  const visible = RAILS.filter((r) => (rails[r.key] ?? []).length > 0);
  if (visible.length === 0) return null;

  return (
    <section
      aria-label="Discover more on ILWIR"
      className="mt-16 border-t border-gold/10 pt-10"
    >
      <header className="mb-6">
        <div className="text-[11px] font-bold uppercase tracking-[0.4em] text-gold">
          {heading}
        </div>
        <h2 className="mt-2 font-display text-2xl font-bold text-foreground md:text-3xl">
          Keep exploring ILWIR
        </h2>
      </header>

      <div className="space-y-10">
        {visible.map((r) => {
          const items = rails[r.key];
          return (
            <div key={r.key}>
              <div className="mb-3 flex items-baseline justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-[0.35em] text-gold/80">
                    {r.eyebrow}
                  </div>
                  <h3 className="font-display text-lg font-semibold text-foreground">
                    {r.title}
                  </h3>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item, i) => (
                  <RailCard key={`${r.key}-${i}-${item.href}`} item={item} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
