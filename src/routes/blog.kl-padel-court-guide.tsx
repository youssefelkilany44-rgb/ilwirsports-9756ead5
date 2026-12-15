import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/kl-padel-court-guide";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/kl-padel-court-guide")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Where to Play Padel in Kuala Lumpur: 2026 Guide | ILWIR",
      description:
        "A 2026 guide to padel in Kuala Lumpur: how to judge a court, what a session really costs, indoor vs outdoor, and how a solo player finds a competitive four.",
      datePublished: PUBLISHED,
      keywords:
        "padel kuala lumpur, padel kl, padel court kl, where to play padel kuala lumpur, padel malaysia 2026, padel near me kl, padel booking kuala lumpur",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · KUALA LUMPUR"
      title="Where to Play Padel in Kuala Lumpur: 2026 Guide"
      intro="Padel went from a curiosity to KL's fastest-growing racquet sport in about three years, and new courts are opening faster than any list can track. Rather than a leaderboard that is stale in a month, here is how to judge any KL padel venue and get onto a court that suits your level."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Indoor vs outdoor in a KL climate",
          body: [
            "KL padel splits into two worlds. Indoor and covered courts play consistently and survive the afternoon storms, but cost more and book out first. Outdoor courts are cheaper and often better ventilated, but a 5pm downpour can wipe your session.",
            "If you are booking more than a day ahead in monsoon season, pay for covered. For a same-evening game after the rain has passed, outdoor is the value play.",
          ],
        },
        {
          heading: "How to judge a court in ninety seconds",
          body: [
            "Look at the glass and the turf. Tempered glass walls with no flex give a true bounce; cheap panels wobble and kill rebounds. The turf should be even, freshly sanded, and not bald at the service line where everyone stands.",
            "Then look up: proper padel needs real height clearance and even lighting with no dark corners. A court that is too low or patchily lit turns lobs into a lottery.",
          ],
        },
        {
          heading: "Kuala Lumpur rates, court by court",
          body: [
            "Padel is charged per court, not per player, which is why a full four is so much cheaper per head. A typical Klang Valley club court runs about RM100 per hour off-peak and RM120 to RM140 at peak; premium indoor and panoramic courts reach roughly RM180 to RM200 at peak. Split four ways that is broadly RM25 to RM50 per player per hour. Add racket rental of roughly RM15 to RM30 if you do not own one, and a can of balls that lasts about two doubles sessions.",
            "A realistic budget for a twice-a-week casual player lands around RM350 to RM450 a month. One booking trap: some venues and most international platforms quote per 90-minute session rather than per hour, because 90 minutes is the natural length of a padel match, so always check which unit a price refers to. Treat these as typical ranges and confirm current rates when you book.",
          ],
        },
        {
          heading: "Beginner clinics are the cheat code",
          body: [
            "Padel is easy to start and brutal to fake. The players who improve fastest almost all did a handful of coach-led clinics early, learning the wall bounce and the lob instead of swinging like it is tennis.",
            "Most KL venues run weekend beginner clinics. Two or three of these will do more for your game than a month of flailing in social matches.",
          ],
        },
        {
          heading: "The solo-player problem",
          body: [
            "Padel demands exactly four. That is the entire friction of the sport: too few and you cannot play, too many and someone sits out. WhatsApp groups are terrible at landing on four.",
            "On ILWIR you post or join a KL padel session capped at four, everyone pays their share up front, and the matchmaking fills the last seats. A solo player gets a real game instead of a dead group chat.",
          ],
        },
      ]}
      cta={{ label: "Find open padel in KL tonight", to: "/sessions" }}
    />
  ),
});
