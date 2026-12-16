import { createFileRoute, redirect } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/best-futsal-courts-kuala-lumpur";
const PUBLISHED = "2026-05-20";

export const Route = createFileRoute("/blog/best-futsal-courts-kuala-lumpur")({
  // 301, not a hop: this post is retired into a better page.
  // Consolidated into the longer, newer guide on the same subject.
  beforeLoad: () => {
    throw redirect({ to: "/blog/$slug", params: { slug: "where-to-play-social-football-futsal-kuala-lumpur" }, statusCode: 301 });
  },
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "KL Futsal Courts: How to Pick a Good One (2026) | ILWIR",
      description:
        "How to judge a futsal court in Kuala Lumpur before you book: surface, drainage, lighting, honest price ranges, and peak-hour tactics.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "futsal kuala lumpur, futsal courts kl, best futsal kl, futsal bangsar, futsal cheras, futsal mont kiara, book futsal kl",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · KUALA LUMPUR"
      title="KL Futsal Courts: How to Pick a Good One (2026)"
      intro="Kuala Lumpur has more futsal courts per square kilometre than almost any city in Southeast Asia — and the quality varies wildly. Operators, rates and line-ups change every season, so instead of a leaderboard that goes stale, here is how to read any KL court like a regular and book one worth your evening."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Surface first: turf, vinyl, or cement",
          body: [
            "KL courts run the full range from proper synthetic turf and sprung vinyl down to bare cement with a thin mat. A grippy, even surface with real cushioning is worth paying more for — a slick or rock-hard floor is where ankles and knees go to die.",
            "Before you commit a group to a regular slot, walk the court and plant a hard change of direction. If your shoe skids or you feel the impact through your knees, keep looking.",
          ],
        },
        {
          heading: "Drainage and roofing: the KL rain test",
          body: [
            "The afternoon storm is the great decider of KL futsal. Fully indoor courts with genuine turf play the same in any weather but cost more and book out first. Covered outdoor courts stay playable in light rain but flood at the edges when it really comes down.",
            "If you book more than a day ahead in monsoon season, pay for a roof. For a same-evening game after the rain has passed, an outdoor cage is the value play.",
          ],
        },
        {
          heading: "Lighting and facilities",
          body: [
            "Even, glare-free floodlighting matters more than most players think — patchy lights turn night games into guesswork. Proper changing rooms and somewhere dry to leave your bag separate the venues you rebook from the ones you tolerate once.",
            "Parking is the hidden friction in Mont Kiara, Bangsar and Cheras on weeknights. A court with confirmed parking beats a slightly better court that costs you forty minutes of circling.",
          ],
        },
        {
          heading: "How price tracks surface and roofing",
          body: [
            "Futsal is priced per court, so the per-head math depends entirely on filling the roster. Daytime and off-peak slots commonly start around RM80 per hour, prime evening slots typically run RM120 to RM200, and premium indoor courts can reach more. Split across ten players for a 5-a-side, even a prime slot is usually RM12 to RM25 a head.",
            "These are typical ranges, not quotes — rates move with venue and season, so confirm the current rate when you book.",
          ],
        },
        {
          heading: "How to actually get a game",
          body: [
            "The hardest part of KL futsal isn't finding a court — it's filling it. WhatsApp groups collapse the day before, deposits get awkward, no-shows ruin the night.",
            "ILWIR fixes that: post your court on the discover map, set the fee, and players pay through QR before they show up. No more chasing small change from your group chat.",
          ],
        },
      ]}
      cta={{ label: "Find futsal in KL tonight", to: "/futsal-kuala-lumpur" }}
    />
  ),
});
