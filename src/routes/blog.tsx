import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";

const POSTS = [
  {
    slug: "best-futsal-courts-kuala-lumpur",
    title: "Best Futsal Courts in Kuala Lumpur (2026)",
    excerpt:
      "From Powerleague to Pickle Social — the KL futsal courts worth your booking, ranked by surface, vibe and price.",
    date: "2026-05-20",
  },
  {
    slug: "padel-malaysia-2026-guide",
    title: "Padel Malaysia 2026 Guide — Clubs, Costs & How to Start",
    excerpt:
      "Padel is exploding in Malaysia. Where to play, how much it costs, and how to find your first four players.",
    date: "2026-05-22",
  },
  {
    slug: "how-to-host-your-first-sports-session",
    title: "How to Host Your First Sports Session (Without the Drama)",
    excerpt:
      "Booking the court is the easy part. Here's how experienced ILWIR hosts handle pricing, RSVPs and no-shows.",
    date: "2026-05-24",
  },
  {
    slug: "badminton-petaling-jaya-courts",
    title: "Best Badminton Courts in Petaling Jaya (2026)",
    excerpt:
      "Setia Alam, KGPA, Kelana Jaya — the PJ badminton courts where the rallies actually feel good.",
    date: "2026-05-26",
  },
  {
    slug: "padel-subang-where-to-play",
    title: "Padel in Subang — Where to Play, Costs & How to Start (2026)",
    excerpt:
      "Subang is now Malaysia's busiest padel scene. Three venues, real costs, and how to find your first four.",
    date: "2026-05-26",
  },
  {
    slug: "sports-community-malaysia",
    title: "How to Build a Sports Community in Malaysia (2026 Playbook)",
    excerpt:
      "Real tactics from Malaysian club founders — grow from 5 to 500 without burning out the core.",
    date: "2026-05-26",
  },
  {
    slug: "women-sports-malaysia",
    title: "Women's Sports in Malaysia — Where to Play in 2026",
    excerpt:
      "Women-only and women-friendly futsal, badminton, padel and netball sessions across KL, PJ and Subang.",
    date: "2026-05-26",
  },
  {
    slug: "sports-near-me-malaysia",
    title: "Sports Near Me — How to Find Games in Malaysia Tonight",
    excerpt:
      "Stop scrolling dead WhatsApp groups. Here's how to find open futsal, badminton, padel and pickleball sessions near you tonight.",
    date: "2026-05-26",
  },
];

export const Route = createFileRoute("/blog")({
  head: () => ({
    meta: [
      { title: "Blog — Sports in Malaysia | ILWIR" },
      {
        name: "description",
        content:
          "Guides, court reviews and host playbooks for futsal, badminton, padel and pickleball across Malaysia.",
      },
      { property: "og:title", content: "Blog — Sports in Malaysia | ILWIR" },
      {
        property: "og:description",
        content:
          "Guides, court reviews and host playbooks for futsal, badminton, padel and pickleball across Malaysia.",
      },
      { property: "og:url", content: `${APP_ORIGIN}/blog` },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: `${APP_ORIGIN}/blog` }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Blog",
              "@id": `${APP_ORIGIN}/blog#blog`,
              name: `${APP_BRAND} Blog`,
              url: `${APP_ORIGIN}/blog`,
              inLanguage: "en-MY",
              publisher: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
              blogPost: POSTS.map((p) => ({
                "@type": "BlogPosting",
                headline: p.title,
                description: p.excerpt,
                datePublished: p.date,
                dateModified: p.date,
                author: { "@type": "Organization", name: APP_BRAND },
                url: `${APP_ORIGIN}/blog/${p.slug}`,
                mainEntityOfPage: `${APP_ORIGIN}/blog/${p.slug}`,
              })),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Home", item: APP_ORIGIN },
                { "@type": "ListItem", position: 2, name: "Blog", item: `${APP_ORIGIN}/blog` },
              ],
            },
          ],
        }),
      },
    ],
  }),
  component: BlogIndex,
});

function BlogIndex() {
  return (
    <div className="relative min-h-dvh overflow-hidden bg-background text-pearl">
      <main className="relative z-10 mx-auto max-w-2xl px-6 pb-24 pt-16">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">
          ILWIR · BLOG
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">
          Sports in Malaysia, played better.
        </h1>
        <p className="mt-4 text-base text-mist">
          Court reviews, host playbooks, and how-to guides for futsal, badminton,
          padel and pickleball.
        </p>

        <ul className="mt-12 space-y-4">
          {POSTS.map((p) => (
            <li key={p.slug}>
              <Link
                to={`/blog/${p.slug}` as never}
                preload="intent"
                className="block rounded-2xl border border-gold/20 bg-card/40 p-5 backdrop-blur-md transition hover:bg-card/60"
              >
                <time
                  dateTime={p.date}
                  className="text-[10px] uppercase tracking-[0.3em] text-gold"
                >
                  {new Date(p.date).toLocaleDateString("en-MY", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </time>
                <h2 className="mt-2 font-display text-xl font-bold text-pearl">
                  {p.title}
                </h2>
                <p className="mt-2 text-sm text-mist">{p.excerpt}</p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
