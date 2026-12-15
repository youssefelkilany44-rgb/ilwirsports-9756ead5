import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/padel-subang-where-to-play";
const PUBLISHED = "2026-05-26";

export const Route = createFileRoute("/blog/padel-subang-where-to-play")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Padel in Subang: Where to Play, Costs & How to Start (2026) | ILWIR",
      description:
        "A player's guide to padel in Subang and Subang Jaya: how to judge a court, what a session typically costs, and how to find your first four players.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "padel subang, padel subang jaya, padel malaysia, padel courts subang, padel near me, padel usj, where to play padel kl",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · SUBANG"
      title="Padel in Subang: Where to Play, Costs & How to Start (2026)"
      intro="Subang and Subang Jaya have grown a steady padel scene, with new courts opening regularly. Operators and rates shift fast, so rather than a leaderboard that goes stale, here is how to judge any Subang court and get your first games booked."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "How to judge a Subang court in ninety seconds",
          body: [
            "Look at the glass and the turf. Tempered glass walls with no flex give a true bounce; cheap panels wobble and kill rebounds. The turf should be even, freshly sanded, and not bald at the service line where everyone stands.",
            "Then look up: proper padel needs real height clearance and even lighting with no dark corners. A court that is too low or patchily lit turns lobs into a lottery.",
          ],
        },
        {
          heading: "Covered vs outdoor in Subang weather",
          body: [
            "Covered courts play consistently through the afternoon storms but cost more and book out first. Outdoor courts with floodlights are cheaper and often better ventilated, but a 5pm downpour can wipe your session.",
            "If you book more than a day ahead in monsoon season, pay for covered. For a same-evening game after the rain has passed, outdoor is the value play.",
          ],
        },
        {
          heading: "Clinics and ladders: the beginner fast lane",
          body: [
            "Padel is easy to start and brutal to fake. Players who improve fastest usually did a handful of coach-led clinics early, learning the wall bounce and the lob instead of swinging like it is tennis.",
            "Many Subang venues run weekend beginner clinics and coach-led ladders — the easiest way for a solo player to find competitive games at the right level.",
          ],
        },
        {
          heading: "What a Subang booking splits to per player",
          body: [
            "Padel is charged per court, not per player, which is why a full four is so much cheaper per head. A typical Klang Valley club court runs about RM100 per hour off-peak and RM120 to RM140 at peak; premium indoor courts reach roughly RM180 to RM200 at peak. Split four ways that is broadly RM25 to RM50 per player per hour. Add racket rental of roughly RM15 to RM30 if you do not own one.",
            "One booking trap: some venues quote per 90-minute session rather than per hour, because 90 minutes is the natural length of a padel match, so always check which unit a price refers to. Treat these as typical ranges and confirm current rates when you book. A realistic budget for a twice-a-week casual player lands around RM350 to RM450 a month.",
          ],
        },
        {
          heading: "How to find your first four",
          body: [
            "Padel needs exactly four players. That's the friction. WhatsApp groups overshoot or undershoot, last-minute drops kill bookings, deposits get awkward.",
            "ILWIR fixes that: post your Subang court on the discover map, cap at four, players pay through QR before they show. Browse open padel sessions in Subang tonight and book in.",
          ],
        },
      ]}
      cta={{ label: "Find padel in Subang tonight", to: "/padel-subang" }}
    />
  ),
});
