import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/padel-malaysia";
const FAQS = [
  {
    q: "Where can I play padel in Malaysia?",
    a: "Padel is growing fast across KL, PJ, Subang and JB. ILWIR lists open padel courts and sessions — join one tonight.",
  },
  {
    q: "I'm new to padel — can I still join?",
    a: "Yes. Filter sessions by 'beginner' skill. Many ILWIR hosts run intro games specifically for first-timers.",
  },
  {
    q: "Can I find a padel partner?",
    a: "Join any public session as a single — the host pairs you with three others. Or post a 'looking for partner' session yourself.",
  },
  {
    q: "Are padel clubs on ILWIR?",
    a: "Yes — clubs can run recurring sessions, sell memberships, and manage their padel community in one place.",
  },
];

export const Route = createFileRoute("/padel-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Padel Malaysia — Find Courts, Games & Partners | ILWIR",
      description:
        "Find padel courts and open games across Malaysia. Join sessions in KL, PJ, Subang and JB. Free to join, beginner-friendly, premium experience.",
      sport: "Padel",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Padel"
      region="Malaysia"
      hero={{
        eyebrow: "PADEL · MALAYSIA",
        title: "Padel is exploding in Malaysia. Don't miss the next game.",
        subtitle:
          "Discover padel courts and open sessions across KL, PJ, Subang and JB. Join solo or with friends — we'll match you with a four.",
      }}
      highlights={[
        {
          title: "Find a court tonight",
          body: "Browse open padel sessions on the discover map — filtered by skill, time and price.",
        },
        {
          title: "Beginner-welcome",
          body: "Hosts tag intro sessions for first-timers. Pick up your first racket without the awkwardness.",
        },
        {
          title: "Auto-matched fours",
          body: "Join solo and we'll pair you with three others at your level. No more chasing group chats.",
        },
        {
          title: "Padel clubs welcome",
          body: "Run memberships, sell sessions and host tournaments — all from your ILWIR club page.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Subang Jaya",
        "Shah Alam",
        "Cyberjaya",
        "Putrajaya",
        "Johor Bahru",
        "Penang",
      ]}
      faqs={FAQS}
    />
  ),
});
