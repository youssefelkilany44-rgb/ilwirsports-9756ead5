import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/how-to-host-your-first-sports-session";
const PUBLISHED = "2026-05-24";

export const Route = createFileRoute("/blog/how-to-host-your-first-sports-session")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "How to Host Your First Sports Session (Without the Drama) | ILWIR",
      description:
        "Booking the court is the easy part. Here's how experienced hosts handle pricing, RSVPs and no-shows so your first session actually happens.",
      datePublished: PUBLISHED,
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
      keywords:
        "host sports session, organize futsal game, host badminton, sports host malaysia, manage rsvp sports, avoid no-shows sports",
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="PLAYBOOK · HOSTS"
      title="How to Host Your First Sports Session (Without the Drama)"
      intro="Anyone can book a court. The hard part is filling it with the right people, collecting the money before game day, and avoiding the 'sorry bro can't make it' message at 6 PM. Here's a hosting playbook built from how regular ILWIR hosts actually run their sessions."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Step 1: Pick a slot that actually fills",
          body: [
            "Weeknights 8–10 PM and Saturday mornings 8–11 AM are the easiest windows to fill in Malaysia. Avoid Sunday evenings (family time) and anything that collides with maghrib or jumu'ah.",
            "ILWIR's scheduler greys out prayer windows by default — use that, your Muslim players will notice.",
          ],
        },
        {
          heading: "Step 2: Price for full attendance, not best case",
          body: [
            "Take total court cost ÷ minimum viable players, not maximum. If you need 8 to play but the court is RM200, price at RM30 (covers 7) — that way one dropout doesn't put you out of pocket.",
            "Charge upfront through ILWIR's QR pay-on-RSVP. If players haven't paid, they haven't really committed.",
          ],
        },
        {
          heading: "Step 3: Set skill level explicitly",
          body: [
            "The #1 reason new hosts get bad reviews: skill mismatch. Tag your session as casual, intermediate, or advanced — and gatekeep gently. A confused advanced player and a smashed beginner both leave unhappy.",
          ],
        },
        {
          heading: "Step 4: Lock RSVPs 24 hours out",
          body: [
            "Set your ILWIR session to auto-close RSVPs the night before. Last-minute joiners are the highest no-show risk. If a paid player drops, ILWIR's waitlist auto-promotes the next person.",
          ],
        },
        {
          heading: "Step 5: Send a 2-hour reminder",
          body: [
            "ILWIR sends an automatic reminder, but a personal nudge in the session chat 2 hours before kickoff cuts no-shows noticeably. Mention the weather, the court entrance, the parking — small touches signal you actually run a tight ship.",
          ],
        },
        {
          heading: "Step 6: Check players in at the court",
          body: [
            "Use ILWIR's check-in flow at the venue. It builds your host reputation score, and players whose attendance shows up consistently get priority on future sessions — your community polices itself.",
          ],
        },
        {
          heading: "What experienced hosts do differently",
          body: [
            "They run the same slot every week. They have a 'core 6' who always come, and ILWIR fills the remaining spots from the public pool. They never argue about money because everyone paid before they arrived. And when someone flakes, the reputation score quietly handles it for them.",
          ],
        },
      ]}
      cta={{ label: "Host your first session", to: "/host" }}
    />
  ),
});
