import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/halal-sports-nutrition-malaysia";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/halal-sports-nutrition-malaysia")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "Halal Sports Nutrition: Pre-Match Fuel & Recovery in Malaysia | ILWIR",
      description:
        "Practical halal sports nutrition for Malaysian amateur athletes: what to eat before a match, how to fuel around fasting and prayer, and how to recover, using everyday local food.",
      datePublished: PUBLISHED,
      keywords:
        "halal sports nutrition, pre match meal malaysia, halal protein malaysia, sports recovery food, halal supplements malaysia, futsal nutrition, athlete diet malaysia",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="NUTRITION · MALAYSIA"
      title="Halal Sports Nutrition: Pre-Match Fuel & Recovery in Malaysia"
      intro="You do not need imported powders to fuel a good game. Malaysia's everyday food is full of clean, halal, high-performance fuel, most amateur players just eat it at the wrong times. This is a practical guide to pre-match fuel and recovery built entirely around food you can buy at any mamak or pasar, with the prayer and fasting realities of Malaysian life baked in."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "The pre-match window: timing beats content",
          body: [
            "Most amateur players either eat nothing and run out of fuel by the second half, or eat a heavy rice meal thirty minutes before kickoff and cramp. The fix is timing. Aim for a proper carbohydrate-led meal two to three hours before you play, then only a light top-up close to game time.",
            "A plate of rice with grilled chicken or fish two hours out is close to ideal Malaysian pre-match fuel: slow carbs, clean protein, all halal and available anywhere.",
          ],
        },
        {
          heading: "What to eat right before kickoff",
          body: [
            "In the last hour you want fast, light energy that will not sit in your stomach. A banana, a couple of kurma (dates), or a slice of roti are perfect: quick carbohydrate, easy to digest, no grease.",
            "Skip the fried and the creamy in this window. Nasi lemak with heavy sambal and fried chicken is a wonderful meal and a terrible pre-match snack; the fat slows digestion and you will feel it when you sprint.",
          ],
        },
        {
          heading: "Hydration in the Malaysian heat",
          body: [
            "You are playing in heat and humidity that pulls water and salt out of you fast. Plain water alone is not always enough for a hard evening match. Start hydrated hours before, not by chugging at kickoff.",
            "For a sweaty game, a pinch of salt and a squeeze of lime in water, or plain coconut water, replaces electrolytes cheaply and halal. If your shirt is crusted with salt after a game, you are under-replacing and it is costing you in the final minutes.",
          ],
        },
        {
          heading: "Recovery: the two-hour window",
          body: [
            "The hours right after a match are when your body rebuilds. Getting protein and carbohydrate in within about two hours of finishing speeds recovery and cuts next-day soreness noticeably.",
            "You do not need a shake. A bowl of soup with meat, or rice with egg and vegetables, does the job. If you want convenience, a carton of halal milk plus a banana is a legitimate recovery snack backed by real science.",
          ],
        },
        {
          heading: "Fuelling around fasting and late prayers",
          body: [
            "Playing during Ramadan or after Isha changes everything about timing. If you train or play after breaking fast, treat iftar as your pre-match meal: break gently with dates and water, then eat a fuller balanced meal, and give it time before you exert.",
            "For late matches after Maghrib or Isha, do not play on a completely empty stomach and do not play stuffed. A light balanced meal earlier, then dates and water near game time, keeps you sharp without cramping.",
          ],
        },
        {
          heading: "A note on supplements and halal certification",
          body: [
            "You almost certainly do not need supplements as an amateur; real food covers it. If you do use protein powder or anything similar, check for genuine halal certification, because gelatine, enzymes, and some additives can be derived from non-halal sources.",
            "When in doubt, food first. Whole halal food is cheaper, safer, and works. This guide is general information, not medical advice; anyone with a health condition should speak to a doctor or dietitian.",
          ],
        },
      ]}
      cta={{ label: "Find a match to fuel up for", to: "/sessions" }}
    />
  ),
});
