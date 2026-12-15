import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/sports-near-me-malaysia";
const PUBLISHED = "2026-05-26";

export const Route = createFileRoute("/blog/sports-near-me-malaysia")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Sports Near Me — How to Find Games in Malaysia Tonight (2026) | ILWIR",
      description:
        "Stop scrolling dead WhatsApp groups. Here's how to find futsal, badminton, padel or pickleball sessions near you in Malaysia — open to join tonight.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "sports near me, futsal near me, badminton near me, padel near me, pickleball near me, sports app malaysia, find sports games malaysia, casual sports kl",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · MALAYSIA"
      title="Sports Near Me — How to Find Games in Malaysia Tonight"
      intro="You can play. You have the gear. You have the time tonight. But the WhatsApp group is dead, Instagram shows nothing useful, and Google Maps lists courts without telling you which have an open game. Here's the actual playbook for finding sports near you in Malaysia in 2026."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Why finding games is broken in Malaysia",
          body: [
            "Most sports communities here live in 80-person WhatsApp groups that go silent for weeks. Court booking apps tell you where to play but not who's playing. Instagram is for highlights, not discovery.",
            "The result: thousands of Malaysians who'd happily play tonight, sitting at home scrolling.",
          ],
        },
        {
          heading: "The discover map",
          body: [
            "ILWIR's discover map shows every open public session in Malaysia — futsal, badminton, padel, pickleball, netball, running, cycling — pinned by venue, sorted by start time.",
            "Filter by sport, distance, skill level and price. Tap to see who's hosting, who's already in, and the prayer-aware time slot.",
          ],
        },
        {
          heading: "Sport + city long-tail pages",
          body: [
            "If you know your sport and city, start with /futsal-kuala-lumpur, /badminton-petaling-jaya or /padel-subang. For broader discovery use /pickleball-malaysia or /padel-malaysia. These pages connect you to relevant public sessions and community resources when available.",
            "These pages auto-update — bookmark the ones you use weekly.",
          ],
        },
        {
          heading: "Quiet-apply clubs",
          body: [
            "If you want a regular fixture, not random pickup: browse public clubs in your sport and apply to one with a culture you actually like. Most are quiet-apply (founder reviews), some are invitation-only — that's the point. Better quality, smaller drama.",
          ],
        },
        {
          heading: "Host your own in 60 seconds",
          body: [
            "Can't find a game that fits? Host one. Pick the court, set the fee, cap the roster, ILWIR handles QR pay, RSVPs and reminders. Your session shows up on the discover map within a minute.",
          ],
        },
      ]}
      cta={{ label: "Open the discover map", to: "/discover" }}
    />
  ),
});
