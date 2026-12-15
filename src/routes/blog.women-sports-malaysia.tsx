import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/women-sports-malaysia";
const PUBLISHED = "2026-05-26";

export const Route = createFileRoute("/blog/women-sports-malaysia")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Women's Sports in Malaysia — Where to Play in 2026 | ILWIR",
      description:
        "How to find women-only and women-friendly futsal, badminton, padel and netball sessions across KL, PJ and Subang: what to look for and how to start.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "women sports malaysia, women futsal kl, women badminton, women padel malaysia, hijab friendly sports, ladies only sports kl, sukan wanita malaysia",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · MALAYSIA"
      title="Women's Sports in Malaysia — Where to Play in 2026"
      intro="Casual sports in Malaysia have historically been a men's world. That's quietly changing — women-only futsal slots, hijab-friendly padel sessions and beginner badminton ladders are all findable if you know what to look for. Here's how."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Women-only futsal in KL",
          body: [
            "Women-only futsal slots run weekly across the Klang Valley, usually on weekday evenings, at mixed-level and open to beginners. Look for sessions explicitly tagged women-only with a named host and a capped roster.",
            "Browse ILWIR's public sessions and filter for women-only games — the listing shows the host, the level tag and who is already in before you commit.",
          ],
        },
        {
          heading: "Hijab-friendly padel & badminton",
          body: [
            "For padel, look for ladies-only clinics and covered court windows, which many venues offer for privacy on request. For badminton, several larger halls accommodate private women-only block bookings — message the host or club directly through the club page to ask.",
            "The right question to ask any host is simple: who else is in the session, and is the slot genuinely closed to outside joiners?",
          ],
        },
        {
          heading: "Beginner-friendly entry points",
          body: [
            "If you've never played: look for sessions tagged beginner-friendly and women-friendly. Good hosts pre-screen the vibe so you're not the only newcomer in a room of regulars.",
            "Many clubs let you try a single session before committing to anything recurring — take the trial before you pay for a package.",
          ],
        },
        {
          heading: "Netball, volleyball, running",
          body: [
            "Netball is alive and well across the Klang Valley, with Sunday morning leagues drawing regular crowds. Women's running groups meet midweek across KL's parks, usually all paces welcome.",
            "Find current listings on ILWIR's discover page rather than trusting a fixed schedule — groups move venues and times with the season.",
          ],
        },
        {
          heading: "How to stay safe booking as a woman",
          body: [
            "Book sessions with verified, named hosts. Prefer capped rosters over open walk-ins. Check who is already listed in the session before you RSVP, and keep first contact inside the app's messaging.",
            "On ILWIR, players control who can see their profile, message them, or invite them. Nothing is public unless you opt in.",
          ],
        },
      ]}
      cta={{ label: "Browse women-friendly sessions", to: "/discover" }}
    />
  ),
});
