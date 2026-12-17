import { createFileRoute, redirect } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/pj-badminton-hall-reviews";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/pj-badminton-hall-reviews")({
  // 301, not a hop: this post is retired into a better page.
  // The landing page carries the same four sections, enriched.
  beforeLoad: () => {
    throw redirect({ to: "/badminton-petaling-jaya", statusCode: 301 });
  },
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Petaling Jaya Badminton Halls: Airflow & Flooring Guide | ILWIR",
      description:
        "How to pick a badminton hall in Petaling Jaya that actually plays well: drift-free airflow, proper mat flooring, lighting, ceiling height, and honest court-rate ranges.",
      datePublished: PUBLISHED,
      keywords:
        "badminton petaling jaya, badminton hall pj, badminton court pj, badminton flooring, badminton airflow, book badminton pj, badminton near me petaling jaya",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · PETALING JAYA"
      title="Petaling Jaya Badminton Halls: Airflow & Flooring Guide"
      intro="Petaling Jaya is stacked with badminton halls, and to a beginner they all look the same. They are not. The two things that separate a hall you rebook from one you never return to are airflow and flooring, and almost nobody checks them before paying. Here is how to read a PJ hall like a regular."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Why airflow beats air-conditioning",
          body: [
            "A shuttle weighs under six grams, so the smallest draft bends its flight. The best badminton halls are engineered for still air: high ceilings, baffled vents, and fans aimed away from the courts, not blasting across them.",
            "A hall that runs strong air-conditioning straight onto the courts is worse than a warm, still hall. If the shuttle drifts on a clear serve, no amount of skill fixes it. Test with a high serve before you commit a regular slot.",
          ],
        },
        {
          heading: "Flooring: mat over concrete, always",
          body: [
            "The gold standard is a proper synthetic badminton mat over a sprung or wooden sub-floor. It grips clean, absorbs landings, and saves your knees over a two-hour session.",
            "Avoid halls where a thin mat sits straight on bare concrete, or worse, painted cement with no mat at all. The give is what protects your joints across years of play, not just one night.",
          ],
        },
        {
          heading: "Ceiling height and lighting",
          body: [
            "Clears and lifts need real vertical clearance; a low ceiling clips your attacking game and kills the overhead. Look for genuinely high roofs with no low beams over the court.",
            "Lighting should be even and glare-free from both ends. Shadows at the back line or a bright lamp in your eyes on the smash are how you lose easy points to the venue, not the opponent.",
          ],
        },
        {
          heading: "Rates at the halls reviewed here",
          body: [
            "Daytime and weekday off-peak court hire around PJ and the wider Klang Valley commonly runs about RM12 to RM15 per hour, with evening peak slots typically around RM20 to RM26. Across four players for doubles that is a few ringgit each, which makes badminton comfortably the cheapest court sport in the Klang Valley. Many halls also discount for multi-hour or recurring bookings.",
            "As always these are typical ranges rather than quotes; the popular halls raise peak rates and sell out days ahead, so confirm and book early.",
          ],
        },
        {
          heading: "Locking a regular court in PJ",
          body: [
            "The best PJ halls sell their prime evening slots as recurring weekly bookings to regular groups, which is why casual players never find them free. The move is to become one of those groups.",
            "Post your PJ court on ILWIR, cap it at four for doubles, and let players pay their share before the session. A held slot with paid players is a slot that does not collapse on the night.",
          ],
        },
      ]}
      cta={{ label: "Find a badminton session in PJ", to: "/sessions" }}
    />
  ),
});
