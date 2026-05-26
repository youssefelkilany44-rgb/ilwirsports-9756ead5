import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/padel-malaysia-2026-guide";

export const Route = createFileRoute("/blog/padel-malaysia-2026-guide")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Padel Malaysia 2026 Guide — Clubs, Costs & How to Start | ILWIR",
      description:
        "Padel is exploding in Malaysia. The clubs worth joining, what a session actually costs, and how to find your first four players in 2026.",
      datePublished: "2026-05-22",
      keywords:
        "padel malaysia, padel kuala lumpur, padel subang, padel clubs malaysia, learn padel kl, padel cost malaysia",
    }),
  component: () => (
    <BlogPost
      eyebrow="GUIDE · MALAYSIA"
      title="Padel Malaysia 2026 Guide — Clubs, Costs & How to Start"
      intro="Two years ago, you could count Malaysia's padel courts on one hand. In 2026, the Klang Valley alone has more than 40 — and demand still outstrips supply. Here's everything you need to know to start playing padel in Malaysia this month."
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
            "The Klang Valley dominates: Pickle Social Club (TTDI, Mont Kiara), Padel Nation (Subang), RAKET (Subang, Bangsar), Reserve Padel (KL Eco City), and a growing list in Petaling Jaya and Cyberjaya.",
            "Outside KL, Penang and Johor Bahru each have 2–3 clubs as of 2026, with new openings every quarter. ILWIR's discover map shows live court availability across all of them.",
          ],
        },
        {
          heading: "What a padel session actually costs",
          body: [
            "Court rental in Malaysia runs RM120–RM200 per hour. Split across four players, that's RM30–RM50 a head — comparable to a premium badminton court. Add RM20–RM40 for racquet rental if you don't own one yet.",
            "Most ILWIR hosts collect court fee + a small organising margin through QR pay-on-RSVP, so you never show up without a confirmed game.",
          ],
        },
        {
          heading: "How to find your first four players",
          body: [
            "This is where most beginners stall. Booking a padel court means committing to filling exactly four spots — and a single dropout kills the session.",
            "On ILWIR, you post the slot publicly and the discover map fills it automatically with skill-matched players. Tag the session 'beginner-friendly' and you'll find others learning too.",
          ],
        },
        {
          heading: "What to bring to your first session",
          body: [
            "Court shoes (clay-court or non-marking), water, a racquet if you have one (rentals are everywhere), and zero ego. Padel rewards positioning over power — your tennis friends will not necessarily dominate.",
          ],
        },
      ]}
      cta={{ label: "Find a padel game", to: "/padel-malaysia" }}
    />
  ),
});
