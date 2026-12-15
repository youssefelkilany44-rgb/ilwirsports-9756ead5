import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/badminton-petaling-jaya-courts";
const PUBLISHED = "2026-05-26";

export const Route = createFileRoute("/blog/badminton-petaling-jaya-courts")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Badminton Courts in PJ: How to Pick a Good Hall (2026) | ILWIR",
      description:
        "How to pick a badminton hall in Petaling Jaya that actually plays well: airflow, flooring, lighting, ceiling height, and honest court-rate ranges.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "badminton court pj, badminton court petaling jaya, badminton petaling jaya, badminton near me, badminton hall pj, badminton court rate pj, badminton malaysia",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · PETALING JAYA"
      title="Badminton Courts in PJ: How to Pick a Good Hall (2026)"
      intro="Badminton is Malaysia's quiet national sport, and Petaling Jaya is dense with halls — community centres, premium clubs and shop-lot setups side by side. To a beginner they all look the same. They are not. Here is how to read a PJ hall like a regular before you pay."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Airflow: the thing nobody checks",
          body: [
            "A shuttle weighs under six grams, so the smallest draft bends its flight. Good halls are engineered for still air: high ceilings, baffled vents, and fans aimed away from the courts rather than blasting across them.",
            "A hall that runs strong air-conditioning straight onto the courts plays worse than a warm, still hall. Test with a high serve before you commit a regular slot — if the shuttle drifts, no skill fixes it.",
          ],
        },
        {
          heading: "Flooring: mat over concrete, always",
          body: [
            "The standard worth paying for is a proper synthetic badminton mat over a sprung or wooden sub-floor. It grips clean, absorbs landings, and saves your knees across a two-hour session.",
            "Be cautious where a thin mat sits straight on bare concrete, or where painted cement has no mat at all. The give is what protects your joints across years of play, not just one night.",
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
          heading: "How the PJ halls' rates track their flooring",
          body: [
            "Daytime and weekday off-peak court hire around PJ and the wider Klang Valley commonly runs about RM12 to RM15 per hour, with evening peak slots typically around RM20 to RM26. Across four players for doubles that is a few ringgit each, which makes badminton comfortably the cheapest court sport in the Klang Valley.",
            "These are typical ranges rather than quotes; popular halls raise peak rates and sell out days ahead, so confirm and book early.",
          ],
        },
        {
          heading: "How PJ players actually find games",
          body: [
            "The pain isn't court supply — it's coordination. WhatsApp groups die mid-week, the same three people pay deposits, no-shows kill the vibe.",
            "ILWIR fixes that: post your PJ court on the discover map, set fee per head, players pay through QR before they show. Browse open badminton sessions in PJ tonight and just turn up.",
          ],
        },
      ]}
      cta={{ label: "Find badminton in PJ tonight", to: "/badminton-petaling-jaya" }}
    />
  ),
});
