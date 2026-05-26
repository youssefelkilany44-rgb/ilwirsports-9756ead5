import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/padel-subang-where-to-play";

export const Route = createFileRoute("/blog/padel-subang-where-to-play")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Padel in Subang — Where to Play, Costs & How to Start (2026) | ILWIR",
      description:
        "Subang and Subang Jaya have quietly become Malaysia's padel heartland. Where to play, what it costs, and how to find your first four players.",
      datePublished: "2026-05-26",
      keywords:
        "padel subang, padel subang jaya, padel malaysia, padel courts subang, padel near me, padel ss15, padel usj, where to play padel kl",
    }),
  component: () => (
    <BlogPost
      eyebrow="GUIDE · SUBANG"
      title="Padel in Subang — Where to Play, Costs & How to Start (2026)"
      intro="Subang has gone from zero padel courts to Malaysia's busiest padel scene in under three years. Cheaper land, faster permits, and a community of early adopters made it the Klang Valley's natural home for the sport. Here's the 2026 player's guide."
      sections={[
        {
          heading: "1. Padel Junkies (USJ)",
          body: [
            "Two glass-walled courts under a roof, premium turf, member-led vibe. Peak rates RM160–RM200/hr per court, split four ways = RM40–RM50 a head per 90-minute session.",
            "Best for: intermediate doubles, league players, anyone who's outgrown the beginner clinics.",
          ],
        },
        {
          heading: "2. The Padel Club Subang",
          body: [
            "Cheaper entry point, three outdoor courts with floodlights, regular open clinics on weekends. Best place to bring a complete beginner without ruining everyone's night.",
            "Best for: first-timers, mixed-skill social play, weekend morning crowd.",
          ],
        },
        {
          heading: "3. Padel Society KL (SS15)",
          body: [
            "Newer venue, hybrid model — court rental + drop-in matchmaking. Their coach-led ladder system is the easiest way for a solo player to find competitive games.",
            "Best for: solo players, ranked play, anyone wanting structured improvement.",
          ],
        },
        {
          heading: "What padel actually costs in Subang",
          body: [
            "Court fee: RM120–RM200/hr depending on venue and slot.",
            "Racket rental: RM15–RM25/session, or buy entry-level for RM350.",
            "Balls: RM30/can, lasts roughly two sessions of doubles.",
            "Realistic budget for a casual player: RM50/session, twice a week = RM400/month.",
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
