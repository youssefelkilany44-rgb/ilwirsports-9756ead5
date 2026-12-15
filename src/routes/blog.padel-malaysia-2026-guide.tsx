import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/padel-malaysia-2026-guide";
const PUBLISHED = "2026-05-22";

export const Route = createFileRoute("/blog/padel-malaysia-2026-guide")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Padel Malaysia 2026 Guide — Clubs, Costs & How to Start | ILWIR",
      description:
        "How to start playing padel in Malaysia in 2026: what the sport is, where to find courts, what a session typically costs, and how to find your first four players.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "padel malaysia, padel kuala lumpur, padel subang, padel clubs malaysia, learn padel kl, padel cost malaysia",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · MALAYSIA"
      title="Padel Malaysia 2026 Guide — Clubs, Costs & How to Start"
      intro="Padel has gone from a curiosity to one of the Klang Valley's fastest-growing racquet sports, and new courts are opening steadily across KL, Subang, Petaling Jaya and Cyberjaya. Here's everything you need to know to start playing padel in Malaysia this month."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "What is padel, in one sentence",
          body: [
            "Padel is a four-player racquet sport played on a glass-walled court roughly a third the size of a tennis court — easier to learn than tennis, more tactical than badminton, and addictive within two sessions.",
          ],
        },
        {
          heading: "Where to play padel in Malaysia",
          body: [
            "The Klang Valley dominates: the densest clusters sit around TTDI, Mont Kiara, Subang, Bangsar and KL Eco City, with more courts steadily opening in Petaling Jaya and Cyberjaya.",
            "Outside KL, Penang and Johor Bahru both have growing scenes with new openings every few months. Because the map changes fast, check ILWIR's discover map for currently listed sessions rather than trusting any fixed venue list.",
          ],
        },
        {
          heading: "What an hour on court runs at Malaysian clubs",
          body: [
            "Padel is charged per court, not per player. A typical Klang Valley club court runs about RM100 per hour off-peak and RM120 to RM140 at peak; premium indoor courts reach roughly RM180 to RM200 at peak. Split across four players, that's broadly RM25 to RM50 a head. Add roughly RM15 to RM30 for racquet rental if you don't own one yet.",
            "Treat these as typical ranges and confirm current rates when you book — some venues quote per 90-minute session rather than per hour.",
          ],
        },
        {
          heading: "How to find your first four players",
          body: [
            "This is where most beginners stall. Booking a padel court means committing to filling exactly four spots — and a single dropout kills the session.",
            "On ILWIR, you post the slot publicly and the discover map fills it with skill-matched players. Tag the session 'beginner-friendly' and you'll find others learning too.",
          ],
        },
        {
          heading: "What to bring to your first session",
          body: [
            "Court shoes (clay-court or non-marking), water, a racquet if you have one (rentals are common), and zero ego. Padel rewards positioning over power — your tennis friends will not necessarily dominate.",
          ],
        },
      ]}
      cta={{ label: "Find a padel game", to: "/padel-malaysia" }}
    />
  ),
});
