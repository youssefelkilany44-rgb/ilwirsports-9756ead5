import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/subang-futsal-playbook";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/subang-futsal-playbook")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Subang Jaya Futsal Playbook: Courts, Costs & Peak Hours (2026) | ILWIR",
      description:
        "A player's guide to booking futsal in Subang Jaya and USJ: what to look for in a court, honest price ranges, peak-hour tactics, and how to fill your team.",
      datePublished: PUBLISHED,
      keywords:
        "futsal subang jaya, futsal usj, futsal court subang, book futsal subang, 5 a side subang, futsal near me subang jaya, futsal booking malaysia",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · SUBANG JAYA"
      title="Subang Jaya Futsal Playbook: Courts, Costs & Peak Hours (2026)"
      intro="Subang Jaya and USJ have one of the densest clusters of futsal courts in the Klang Valley, which is a blessing and a trap: the good slots go fast and the surfaces vary wildly. This guide covers what actually matters when you book, so you spend on a good game instead of a bad floor."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "How to judge a futsal court",
          body: [
            "Rates and operators change constantly in Subang, so judging by price alone is useless within a season. Judge on the four things that do not change month to month: surface quality, ventilation, lighting, and how easy it is to actually get a booking at peak.",
            "Use this as a checklist when you scout a venue in person, not as a fixed leaderboard. Always confirm the current rate before you commit a group.",
          ],
        },
        {
          heading: "1. Surface: the thing that decides your knees",
          body: [
            "Subang courts run the full range from proper sprung vinyl to bare cement with a thin mat on top. A good synthetic or vinyl surface with real grip is worth paying more for; a slick or hard floor is where ankles and knees go to die.",
            "Before you book a regular slot, walk the court and plant a hard change of direction. If your shoe skids or your knee feels the impact, keep looking.",
          ],
        },
        {
          heading: "2. Ventilation and heat",
          body: [
            "Most Subang arenas are covered but not air-conditioned. In a KL evening that means the difference between a playable game and a sauna. Look for cross-ventilation, high roofs, and industrial fans over the court, not just a couple of wall units.",
            "The genuinely air-conditioned courts charge a premium and book out earliest. If you play at 9pm or later, an open-air court cools down and the premium matters less.",
          ],
        },
        {
          heading: "3. Peak-hour reality (and how to beat it)",
          body: [
            "In Subang the 8pm to 11pm weekday window is gold and it disappears days ahead. If you only ever try to book at peak, you will always fight for scraps.",
            "Two fixes: lock a recurring weekly slot with your regulars, or shift to the 6pm to 7:30pm post-work window and the after-11pm graveyard slot, both of which are far cheaper and easier to hold.",
          ],
        },
        {
          heading: "4. Splitting the court cost across ten players",
          body: [
            "Futsal is priced per court and the day/night split is the biggest lever: daytime and off-peak slots commonly start around RM80 per hour, while prime evening slots typically run RM120 to RM150, and premium or air-conditioned courts in the Klang Valley can reach RM200 or more. Split across ten players for a 5-a-side, even a prime slot is usually RM12 to RM20 a head.",
            "These are typical ranges, not quotes. Rates move, so treat any number here as a starting expectation and verify with the venue.",
          ],
        },
        {
          heading: "5. The real bottleneck is not the court, it is the ten players",
          body: [
            "In Subang the courts are plentiful; reliable players are the scarce resource. The recurring failure is a booking held on one person's name, three drop-outs on the day, and a scramble to cover the fee.",
            "This is exactly what ILWIR is built for: post your Subang court, cap it at ten, and have players pay their share through QR before they turn up. No chasing, no covering for no-shows.",
          ],
        },
      ]}
      cta={{ label: "Find a futsal session in Subang tonight", to: "/sessions" }}
    />
  ),
});
