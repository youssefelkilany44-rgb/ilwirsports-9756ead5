import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/sports-community-malaysia";
const PUBLISHED = "2026-05-26";

export const Route = createFileRoute("/blog/sports-community-malaysia")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "How to Build a Sports Community in Malaysia (2026 Playbook) | ILWIR",
      description:
        "Practical tactics for growing a futsal, badminton or padel community from a handful of regulars upward without burning out the core.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "sports community malaysia, sports club malaysia, how to start a sports club, sports app malaysia, futsal community, padel community, malaysian sports",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="PLAYBOOK · MALAYSIA"
      title="How to Build a Sports Community in Malaysia (2026 Playbook)"
      intro="Malaysia has the players. Anyone running a WhatsApp group with 80 silent members can tell you that. What's hard is converting those silent 80 into a real, repeating community that turns up every Tuesday at 8pm. Here's a playbook that works for Malaysian amateur clubs."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "1. Start with a fixed slot, not a fixed crowd",
          body: [
            "The mistake most founders make: trying to please everyone. Tuesday 8pm or Saturday 10am — pick one, run it for 12 weeks, never move it. People build their week around predictability, not flexibility.",
            "Once one slot is full and self-sustaining, add a second. Not before.",
          ],
        },
        {
          heading: "2. Charge from week one",
          body: [
            "Free sessions attract no-shows. Charge a real fee, collected before the session — not at the court. Players who have paid in advance turn up far more reliably than players who haven't.",
            "ILWIR's QR-pay flow handles this cleanly: players pay when they reserve, refund only happens on host cancellation.",
          ],
        },
        {
          heading: "3. Cap the roster, gate the entry",
          body: [
            "Counter-intuitive: smaller, harder-to-join groups grow faster. A 12-person club with a quiet-apply gate becomes a status object. A 200-person WhatsApp free-for-all becomes background noise.",
            "List the club, mark it private-by-invite, let the wait list do your marketing.",
          ],
        },
        {
          heading: "4. Build a culture, not just a fixture",
          body: [
            "Name your club something memorable. Pick a uniform colour. Take group photos. Post the highlight reel.",
            "Prayer-aware scheduling, no-ego rules, post-game makan — these are the things people stay for, not the sport itself.",
          ],
        },
        {
          heading: "5. Use one app for everything",
          body: [
            "Splitting between WhatsApp, Google Forms, PayNow and Instagram is what kills momentum.",
            "ILWIR is built for Malaysian sports clubs end-to-end: roster, sessions, payments, attendance, tournaments, identity — one app, one log-in, no scattered admin.",
          ],
        },
      ]}
      cta={{ label: "Start your club on ILWIR", to: "/clubs/new" }}
    />
  ),
});
