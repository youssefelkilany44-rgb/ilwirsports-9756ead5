import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/best-futsal-courts-kuala-lumpur";

export const Route = createFileRoute("/blog/best-futsal-courts-kuala-lumpur")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Best Futsal Courts in Kuala Lumpur (2026) | ILWIR",
      description:
        "The KL futsal courts worth your booking — Powerleague, Pickle Social, KLFA and more, ranked by surface quality, vibe and price.",
      datePublished: "2026-05-20",
      keywords:
        "futsal kuala lumpur, futsal courts kl, best futsal kl, futsal bangsar, futsal cheras, futsal mont kiara, powerleague kl",
    }),
  component: () => (
    <BlogPost
      eyebrow="GUIDE · KUALA LUMPUR"
      title="Best Futsal Courts in Kuala Lumpur (2026)"
      intro="Kuala Lumpur has more futsal courts per square kilometre than almost any city in Southeast Asia — and the quality varies wildly. After hundreds of ILWIR-hosted sessions across the Klang Valley, here are the courts worth your booking in 2026, ranked by surface, vibe and price."
      sections={[
        {
          heading: "1. Powerleague KL (Mont Kiara)",
          body: [
            "Powerleague is the gold standard for indoor futsal in KL. Genuine FIFA-spec turf, proper changing rooms, no flooding when the rain hits. Bookings run RM160–RM220/hr depending on slot — split across 10 players, that's RM16–RM22 a head.",
            "Best for: intermediate-to-advanced sessions, corporate teams, anyone who hates wet shoes.",
          ],
        },
        {
          heading: "2. Pickle Social Club (TTDI / Mont Kiara)",
          body: [
            "Better known for padel and pickleball, but their futsal cage is underrated — short pitch, fast pace, great for skill work. Members-led vibe, café on-site, parking is the only friction.",
            "Best for: 5-a-side technical sessions, smaller squads, post-game coffee.",
          ],
        },
        {
          heading: "3. KLFA Cheras",
          body: [
            "Old-school FAM-affiliated venue. Pitch surface is honest astroturf — not as pristine as Powerleague but a third of the price. Friday night queues are real; book ahead through your ILWIR host.",
            "Best for: casual sessions, larger groups, value-first players.",
          ],
        },
        {
          heading: "4. The Cage (Setapak)",
          body: [
            "Two outdoor cages with floodlights, open until midnight. Surface is older but the vibe is unbeatable — proper pickup-game energy.",
            "Best for: late-night runs, walk-up scratch games.",
          ],
        },
        {
          heading: "5. SuperSports (Sri Hartamas)",
          body: [
            "Newer venue with rooftop courts and clean facilities. Slightly premium pricing (RM180–RM240/hr) but reliable booking and AC lobby.",
            "Best for: corporate bookings, mixed-skill social sessions.",
          ],
        },
        {
          heading: "How to actually get a game",
          body: [
            "The hardest part of KL futsal isn't finding a court — it's filling it. WhatsApp groups collapse the day before, deposits get awkward, no-shows ruin the night.",
            "ILWIR fixes that: post your court on the discover map, set the fee, and players pay through QR before they show up. No more chasing RM15 from your group chat.",
          ],
        },
      ]}
      cta={{ label: "Find futsal in KL tonight", to: "/futsal-kuala-lumpur" }}
    />
  ),
});
