import { createFileRoute, Link } from "@tanstack/react-router";
import { APP_ORIGIN, APP_BRAND } from "@/lib/routes";
import { BackButton } from "@/components/navigation/BackButton";

const POSTS = [
  {
    slug: "best-futsal-courts-kuala-lumpur",
    title: "KL Futsal Courts: How to Pick a Good One (2026)",
    excerpt:
      "How to judge a KL futsal court before you book: surface, drainage, lighting, honest price ranges, and peak-hour tactics.",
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
    title: "Badminton Courts in PJ: How to Pick a Good Hall (2026)",
    excerpt:
      "Airflow, flooring, lighting and honest court rates — how to read a Petaling Jaya badminton hall before you pay.",
    date: "2026-05-26",
  },
  {
    slug: "padel-subang-where-to-play",
    title: "Padel in Subang: Where to Play, Costs & How to Start (2026)",
    excerpt:
      "How to judge a Subang padel court, what a session typically costs, and how to find your first four players.",
    date: "2026-05-26",
  },
  {
    slug: "sports-community-malaysia",
    title: "How to Build a Sports Community in Malaysia (2026 Playbook)",
    excerpt:
      "Practical tactics for growing a futsal, badminton or padel community from 5 regulars upward without burning out the core.",
    date: "2026-05-26",
  },
  {
    slug: "women-sports-malaysia",
    title: "Women's Sports in Malaysia — Where to Play in 2026",
    excerpt:
      "How to find women-only and women-friendly futsal, badminton, padel and netball sessions across KL, PJ and Subang.",
    date: "2026-05-26",
  },
  {
    slug: "sports-near-me-malaysia",
    title: "Sports Near Me — How to Find Games in Malaysia Tonight",
    excerpt:
      "Stop scrolling dead WhatsApp groups. Here's how to find open futsal, badminton, padel and pickleball sessions near you tonight.",
    date: "2026-05-26",
  },
  {
    slug: "subang-futsal-playbook",
    title: "Subang Jaya Futsal Playbook: Courts, Costs & Peak Hours (2026)",
    excerpt:
      "A player's guide to booking futsal in Subang Jaya and USJ: what to look for in a court, honest price ranges, peak-hour tactics, and how to fill your team.",
    date: "2026-08-24",
  },
  {
    slug: "kl-padel-court-guide",
    title: "Where to Play Padel in Kuala Lumpur: 2026 Guide",
    excerpt:
      "A 2026 guide to padel in Kuala Lumpur: how to judge a court, what a session really costs, indoor vs outdoor, and how a solo player finds a competitive four.",
    date: "2026-08-24",
  },
  {
    slug: "pj-badminton-hall-reviews",
    title: "Petaling Jaya Badminton Halls: Airflow & Flooring Guide",
    excerpt:
      "How to pick a badminton hall in Petaling Jaya that actually plays well: drift-free airflow, proper mat flooring, lighting, ceiling height, and honest court-rate ranges.",
    date: "2026-08-24",
  },
  {
    slug: "sunway-pickleball-scene",
    title: "Pickleball in Bandar Sunway: Courts, Communities & Gear",
    excerpt:
      "A starter guide to pickleball in Bandar Sunway: how to find a court, what gear you actually need, joining the social scene, and finding your first four players.",
    date: "2026-08-24",
  },
  {
    slug: "bangsar-running-routes",
    title: "The Best 5km & 10km Running Routes in Bangsar & Damansara",
    excerpt:
      "Runnable 5km and 10km loops around Bangsar and Damansara: honest terrain, elevation, heat and safety notes, plus how to find a group run so you actually show up.",
    date: "2026-08-24",
  },
  {
    slug: "halal-sports-nutrition-malaysia",
    title: "Halal Sports Nutrition: Pre-Match Fuel & Recovery in Malaysia",
    excerpt:
      "Practical halal sports nutrition for Malaysian amateur athletes: what to eat before a match, how to fuel around fasting and prayer, and how to recover, using everyday local food.",
    date: "2026-08-24",
  },
  {
    slug: "match-day-prayer-scheduling",
    title: "How to Balance Evening Matches with Maghrib & Isha Prayers",
    excerpt:
      "A practical guide for Muslim amateur athletes: how to schedule and play evening sport around Maghrib and Isha without rushing your prayers or missing your game.",
    date: "2026-08-24",
  },
  {
    slug: "futsal-tactics-5-a-side-guide",
    title: "5-a-Side Futsal Tactics: Diamond vs Square Formations",
    excerpt:
      "A clear tactical guide to 5-a-side futsal: how the diamond and square (box) formations work, when to use each, rotation, pressing, and fixing the all-attack chaos.",
    date: "2026-08-24",
  },
];

const BLOG_TITLE = "Blog — Sports in Malaysia | ILWIR";
const BLOG_DESC =
  "Guides, court guides and host playbooks for futsal, badminton, padel and pickleball across Malaysia.";
const BLOG_OG_IMAGE = `${APP_ORIGIN}/og-default.jpg?v=3`;

export const Route = createFileRoute("/blog/")({
  head: () => ({
    meta: [
      { title: BLOG_TITLE },
      { name: "description", content: BLOG_DESC },
      // OpenGraph
      { property: "og:title", content: BLOG_TITLE },
      { property: "og:description", content: BLOG_DESC },
      { property: "og:url", content: `${APP_ORIGIN}/blog` },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: APP_BRAND },
      { property: "og:locale", content: "en_MY" },
      { property: "og:image", content: BLOG_OG_IMAGE },
      { property: "og:image:secure_url", content: BLOG_OG_IMAGE },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: BLOG_TITLE },
      // Twitter
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: BLOG_TITLE },
      { name: "twitter:description", content: BLOG_DESC },
      { name: "twitter:image", content: BLOG_OG_IMAGE },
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
              description: BLOG_DESC,
              inLanguage: "en-MY",
              publisher: {
                "@type": "Organization",
                name: APP_BRAND,
                url: APP_ORIGIN,
                logo: {
                  "@type": "ImageObject",
                  url: BLOG_OG_IMAGE,
                },
              },
              blogPost: POSTS.map((p) => ({
                "@type": "BlogPosting",
                "@id": `${APP_ORIGIN}/blog/${p.slug}#article`,
                headline: p.title,
                description: p.excerpt,
                datePublished: p.date,
                dateModified: p.date,
                image: [BLOG_OG_IMAGE],
                inLanguage: "en-MY",
                author: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
                publisher: { "@type": "Organization", name: APP_BRAND, url: APP_ORIGIN },
                url: `${APP_ORIGIN}/blog/${p.slug}`,
                mainEntityOfPage: `${APP_ORIGIN}/blog/${p.slug}`,
              })),
            },
            {
              // ItemList mirrors blogPost order — stays consistent if the
              // index is ever paginated (each page emits its slice plus
              // rel=prev/next links below).
              "@type": "ItemList",
              "@id": `${APP_ORIGIN}/blog#itemlist`,
              itemListOrder: "https://schema.org/ItemListOrderDescending",
              numberOfItems: POSTS.length,
              itemListElement: POSTS.map((p, i) => ({
                "@type": "ListItem",
                position: i + 1,
                url: `${APP_ORIGIN}/blog/${p.slug}`,
                name: p.title,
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
      {/* Readers land here straight from search, with no in-app history to go
          back through — the bar is the only route into the app. */}
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-gold/15 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/" label="Home" />
        <p className="font-display text-base font-bold text-pearl">Blog</p>
      </header>

      <main className="relative z-10 mx-auto max-w-2xl px-6 pb-24 pt-10">
        <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-gold">ILWIR · BLOG</p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight md:text-5xl">
          Sports in Malaysia, played better.
        </h1>
        <p className="mt-4 text-base text-mist">
          Court reviews, host playbooks, and how-to guides for futsal, badminton, padel and
          pickleball.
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
                <h2 className="mt-2 font-display text-xl font-bold text-pearl">{p.title}</h2>
                <p className="mt-2 text-sm text-mist">{p.excerpt}</p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
