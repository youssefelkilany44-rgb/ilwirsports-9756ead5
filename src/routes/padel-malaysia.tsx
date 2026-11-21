import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/padel-malaysia";
const FAQS = [
  {
    q: "Where can I play padel in Malaysia?",
    a: "Check current padel session listings for your city and preferred date. If none is available, you can organize a game or contact a local venue.",
  },
  {
    q: "I'm new to padel — can I still join?",
    a: "Look for beginner-friendly notes on available session listings, and ask the host about experience and equipment requirements before joining.",
  },
  {
    q: "Can I find a padel partner?",
    a: "You can request a place in a public session with availability or create your own game and invite players. The host decides how to organize the group.",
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
        title: "Explore padel games in Malaysia",
        subtitle:
          "Check current padel sessions or plan a game with friends. Public listings depend on what hosts have created, so availability varies by city and date.",
      }}
      highlights={[
        {
          title: "Find or organize a game",
          body: "Browse current listings by location and date, then confirm the venue and fee before booking. If none is listed, you can create a session.",
        },
        {
          title: "Beginner-welcome",
          body: "Look for session descriptions that welcome beginners. Confirm the host's skill expectations, racket access and venue rules.",
        },
        {
          title: "Arrange a doubles group",
          body: "A padel doubles game needs four players. Join a hosted session with places available or organize a group; teammates are not automatically assigned.",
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
