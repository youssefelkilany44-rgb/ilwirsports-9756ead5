import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/women-sports-malaysia";

export const Route = createFileRoute("/blog/women-sports-malaysia")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Women's Sports in Malaysia — Where to Play in 2026 | ILWIR",
      description:
        "Women-only and women-friendly futsal, badminton, padel and netball sessions across KL, PJ and Subang. Hijab-friendly, beginner-welcome, judgement-free.",
      datePublished: "2026-05-26",
      keywords:
        "women sports malaysia, women futsal kl, women badminton, women padel malaysia, hijab friendly sports, ladies only sports kl, sukan wanita malaysia",
    }),
  component: () => (
    <BlogPost
      eyebrow="GUIDE · MALAYSIA"
      title="Women's Sports in Malaysia — Where to Play in 2026"
      intro="Casual sports in Malaysia have historically been a men's world. That's quietly changing. Women-only futsal cages, hijab-friendly padel sessions, beginner badminton ladders — they exist, you just need to know where to look. Here's the 2026 map."
      sections={[
        {
          heading: "Women-only futsal in KL",
          body: [
            "KL Lionesses run weekly Tuesday sessions at Powerleague Mont Kiara, mixed-level, open to beginners. Cheras Queens FC do Friday nights at KLFA — slightly more competitive.",
            "Both are listed publicly on ILWIR with women-only visibility tags.",
          ],
        },
        {
          heading: "Hijab-friendly padel & badminton",
          body: [
            "Padel Society KL runs ladies-only padel clinics every other Sunday — court windows are covered for privacy.",
            "Setia Alam Sports Arena and KGPA both host private women-only badminton bookings on request — message the host directly through the club page.",
          ],
        },
        {
          heading: "Beginner-friendly entry points",
          body: [
            "If you've never played: look for ILWIR sessions tagged beginner-friendly and women-friendly. Hosts pre-screen the vibe so you're not the only newcomer in a room of regulars.",
            "Most clubs offer a one-session trial, no commitment.",
          ],
        },
        {
          heading: "Netball, volleyball, running",
          body: [
            "Netball is alive and well across the Klang Valley — KL Netball League runs Sunday morning matches at Bukit Kiara.",
            "Pacers KL women's running group meets every Wednesday at Bukit Aman, all paces welcome. Find them on ILWIR's discover page.",
          ],
        },
        {
          heading: "How ILWIR keeps it safe",
          body: [
            "Verified hosts, visibility controls (women-only, friends-only, public), prayer-aware scheduling, no-ego rules enforced by community moderation.",
            "Players control who can see their profile, message them, or invite them. Nothing public unless you opt in.",
          ],
        },
      ]}
      cta={{ label: "Browse women-friendly sessions", to: "/discover" }}
    />
  ),
});
