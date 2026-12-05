import { createFileRoute } from "@tanstack/react-router";
import { BlogPost } from "@/components/seo/BlogPost";
import { buildSeoArticleHead } from "@/lib/seo-article-meta";

const PATH = "/blog/bangsar-running-routes";
const PUBLISHED = "2026-08-24";

export const Route = createFileRoute("/blog/bangsar-running-routes")({
  head: () =>
    buildSeoArticleHead({
      path: PATH,
      title: "The Best 5km & 10km Running Routes in Bangsar & Damansara | ILWIR",
      description:
        "Runnable 5km and 10km loops around Bangsar and Damansara: honest terrain, elevation, heat and safety notes, plus how to find a group run so you actually show up.",
      datePublished: PUBLISHED,
      keywords:
        "running route bangsar, running damansara, 5km run bangsar, 10km run kuala lumpur, running club kl, group run bangsar, jogging route damansara, running malaysia",
      author: { name: "Yusuf Hatem", role: "Founder, ILWIR Sports" },
    }),
  component: () => (
    <BlogPost
      slug={PATH.replace("/blog/", "")}
      eyebrow="GUIDE · BANGSAR & DAMANSARA"
      title="The Best 5km & 10km Running Routes in Bangsar & Damansara"
      intro="Bangsar and Damansara are deceptively good running country: leafy, undulating, and connected to some of KL's best green corridors, if you know where to string them together. The hills are real, though, and so is the heat. Here is how to plan a 5km or 10km that works, and how to make yourself actually run it."
      author={{ name: "Yusuf Hatem", role: "Founder, ILWIR Sports", profileSlug: "yusuf-hatem" }}
      datePublished={PUBLISHED}
      sections={[
        {
          heading: "Read the terrain before you commit",
          body: [
            "This is not flat running. Bangsar and the Damansara ridges roll constantly, and a route that looks short on a map can punish you with cumulative climb. That is a feature: the hills build strength fast if you respect them.",
            "For your first outing in the area, plan a loop you can cut short. Know an early bail-out point so a rolling 10km does not become a death march in the afternoon heat.",
          ],
        },
        {
          heading: "A realistic 5km loop",
          body: [
            "For 5km, favour the residential loops through the older Bangsar sections and the connector parks: shaded, lower traffic, and enough gentle up-and-down to make it a proper workout without wrecking a beginner.",
            "Run it so the climb comes early and the finish is downhill, which is far kinder on tired legs than grinding uphill to the line.",
          ],
        },
        {
          heading: "Building the 10km",
          body: [
            "The honest way to a 10km here is to link two 5km loops or extend along the green corridors toward the Damansara side, where longer uninterrupted stretches let you settle into a rhythm.",
            "Watch total elevation, not just distance. A 10km with real cumulative climb in KL heat is a harder effort than a flat 10km elsewhere, so pace conservatively for the first half.",
          ],
        },
        {
          heading: "Heat, timing and hydration",
          body: [
            "The single biggest factor here is not the route, it is the clock. Midday running in KL is genuinely dangerous. Run early morning before the heat builds, or after sundown once it releases.",
            "Carry water on anything past 5km, and if you are running after Maghrib, take a proper light meal and rehydrate first rather than pushing out on empty.",
          ],
        },
        {
          heading: "Safety and why you should run with people",
          body: [
            "Some of the prettiest connectors have narrow or unlit stretches. After dark, stick to well-lit roads, wear something reflective, and share your route. A solo night run on a quiet ridge is not the move.",
            "The deeper reason to run with a group is simpler: you show up. A 6am solo run is easy to skip; a 6am run where three people are waiting is not. Post or join a Bangsar group run on ILWIR and let the commitment carry you out the door.",
          ],
        },
      ]}
      cta={{ label: "Find a group run near you", to: "/sessions" }}
    />
  ),
});
