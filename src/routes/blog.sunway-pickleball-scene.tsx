import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/sunway-pickleball-scene";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/sunway-pickleball-scene")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Pickleball in Bandar Sunway: Courts, Communities & Gear | ILWIR",
      description:
        "A starter guide to pickleball in Bandar Sunway: how to find a court, what gear you actually need, joining the social scene, and finding your first four players.",
      datePublished: PUBLISHED,
      keywords:
        "pickleball bandar sunway, pickleball sunway, pickleball malaysia, pickleball court sunway, pickleball near me, pickleball paddle malaysia, pickleball beginner",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · BANDAR SUNWAY"
      title="Pickleball in Bandar Sunway: Courts, Communities & Gear"
      intro="Pickleball is the fastest sport to fall in love with: the rules click in one session and the rallies feel good immediately. Bandar Sunway, with its student density and courts already lined for multiple sports, has become one of the Klang Valley's easiest places to start. Here is what a beginner actually needs to know."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Where pickleball gets played in Sunway",
          body: [
            "Most pickleball in the Klang Valley runs on converted courts: repurposed tennis, futsal, or multipurpose halls with pickleball lines added and portable nets set up. In and around Bandar Sunway you will find slots at community sports centres and multi-sport venues rather than dedicated pickleball-only arenas.",
            "Because it rides on shared courts, availability shifts week to week. The reliable way to play is to follow an active local group rather than hunting for a fixed venue.",
            "On cost, pickleball is charged per court and is one of the cheapest ways to play: Malaysian venues commonly run roughly RM20 per hour for an outdoor court and around RM35 per hour for a covered one, often with off-peak, student and senior discounts. Split across four that is a few ringgit each. Check whether the quoted rate includes SST, and confirm current pricing when you book.",
          ],
        },
        {
          heading: "The gear you actually need (and what you do not)",
          body: [
            "You need three things: a paddle, court shoes with proper lateral grip, and the right balls, outdoor balls outdoors, indoor balls indoors (they are different, and the wrong one plays badly).",
            "You do not need to buy a paddle at all to start. Most venues rent one for around RM5 to RM10 a session, which is the sensible way to try the sport before committing. When you do buy, entry paddles span a wide range on the Malaysian marketplaces, so try a few rentals first and learn what weight you actually like. Spend on shoes before you spend on a premium paddle; the sport is all sharp stops and direction changes.",
          ],
        },
        {
          heading: "Learn the kitchen or lose forever",
          body: [
            "The one rule that separates people who get it from people who flail is the non-volley zone, the kitchen. You cannot smash from inside it, and almost every beginner point is won or lost on discipline at that line.",
            "Spend your first session just learning the dink and the kitchen rule. It is the single highest-return thing to practise and it is why pickleball rewards placement over power.",
          ],
        },
        {
          heading: "The social scene is the whole point",
          body: [
            "Pickleball in Sunway is overwhelmingly social and mixed-level; a strong player and a total beginner can share a doubles court and both have fun, which is rare in racquet sports. The community is welcoming precisely because the barrier to entry is so low.",
            "The catch is the same as every four-player sport: you need to actually assemble four people at the same court at the same time.",
          ],
        },
        {
          heading: "Finding your first four in Sunway",
          body: [
            "This is where new players stall. You have a paddle and no group, or a group and no court, or a court and only three confirmed.",
            "On ILWIR you post or join a Sunway pickleball session capped at four, players pay their share up front, and the open seats fill from the community. It turns wanting to try pickleball into a booked game this week.",
          ],
        },
      ]}
      cta={{ label: "Find a pickleball session in Sunway", to: "/sessions" }}
    />
  ),
});
