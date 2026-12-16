import { createFileRoute, redirect } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/match-day-prayer-scheduling";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/match-day-prayer-scheduling")({
  // 301, not a hop: this post is retired into a better page.
  // Consolidated into the newer, disclosed article on the same subject.
  beforeLoad: () => {
    throw redirect({ to: "/blog/$slug", params: { slug: "prayer-aware-evening-sports-schedule-malaysia" }, statusCode: 301 });
  },
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "How to Balance Evening Matches with Maghrib & Isha Prayers | ILWIR",
      description:
        "A practical guide for Muslim amateur athletes: how to schedule and play evening sport around Maghrib and Isha without rushing your prayers or missing your game.",
      datePublished: PUBLISHED,
      keywords:
        "maghrib isha sport, prayer aware sports, muslim athlete schedule, futsal after maghrib, evening match prayer, prayer break sports malaysia, muslim friendly sports",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="DEEN · MATCH DAY"
      title="How to Balance Evening Matches with Maghrib & Isha Prayers"
      intro="For a Muslim playing amateur sport in Malaysia, the hardest scheduling problem is not the court, it is the two prayers that fall right in the middle of prime playing hours. Maghrib and Isha bracket almost every good evening slot. Rushing either one to squeeze in a game is the wrong trade. Here is how to plan match day so your prayer and your sport both get their due."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Know the two windows you are working with",
          body: [
            "Maghrib enters at sunset and its window is short, closing when Isha comes in; this is the tight one that catches players out. Isha then runs long into the night, which is your friend for late games.",
            "The whole art of scheduling match day is respecting the short Maghrib window and using the long Isha window. Once you see it that way, the good slots become obvious.",
          ],
        },
        {
          heading: "The three clean scheduling patterns",
          body: [
            "Pattern one, pray Maghrib first, then play: perform Maghrib on time as it enters, then take a court slot that starts after and finishes with room for Isha. This is the cleanest option and the one to default to.",
            "Pattern two, play a late slot fully inside Isha: since Isha runs long, a game that starts after Isha has entered lets you pray beforehand and play with no clock pressure at all.",
            "Pattern three, the split with a prayer break: for a long session that straddles a prayer time, build a genuine break into the booking so everyone can pray together, then resume. Planned, this costs you ten minutes; unplanned, it wrecks the game.",
          ],
        },
        {
          heading: "The pattern to avoid",
          body: [
            "The trap is booking a slot that runs right through Maghrib and telling yourself you will just pray after. Maghrib's window is short, the game runs long, and you end up either rushing it at the edge of its time or missing it. Do not design match day around beating the Maghrib clock.",
            "If a slot forces that choice, it is the wrong slot. Move the game, not the prayer.",
          ],
        },
        {
          heading: "Make the prayer break a team norm, not an apology",
          body: [
            "In a mixed group, a confident midway break to pray sets the tone: it is normal, it is planned, and it is quick. The awkwardness only appears when one person has to ask for it unexpectedly.",
            "Agree it when you book, not on the night. A group that knows there is a Maghrib break at a set time plays relaxed; a group improvising it argues.",
          ],
        },
        {
          heading: "Facilities: check for a surau before you commit a group",
          body: [
            "Many Klang Valley sports venues have a surau on site or a mosque within a few minutes; some have neither. For a prayer-timed session, that detail decides the whole plan.",
            "Confirm the prayer facilities when you scout a venue, the same way you check the floor and the parking. It is part of whether the venue works for your group.",
          ],
        },
        {
          heading: "Why prayer-aware scheduling is built into ILWIR",
          body: [
            "This is not an afterthought for us; it is the reason the app exists in the shape it does. Sessions carry their timing clearly so you can see at a glance whether a slot sits before, after, or across a prayer, and plan the break with your group up front.",
            "No ego, no rushing, no choosing between your game and your prayer. Post or join a session and set the prayer break as part of the plan.",
          ],
        },
      ]}
      cta={{ label: "Find a prayer-aware session", to: "/sessions" }}
    />
  ),
});
