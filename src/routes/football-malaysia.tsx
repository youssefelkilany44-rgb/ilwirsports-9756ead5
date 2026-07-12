import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/football-malaysia";
const FAQS = [
  {
    q: "Where can I play football in Malaysia?",
    a: "ILWIR lists football and 7-a-side sessions across Kuala Lumpur, Selangor, Johor and Penang. Open the discover map to find a pitch near you this week.",
  },
  {
    q: "How do I join a football session?",
    a: "Create a free ILWIR account, browse public sessions and tap join. Hosts confirm spots and prayer windows are respected by default.",
  },
  {
    q: "Can I host my own football game?",
    a: "Yes. Set the pitch, kick-off time, fee and capacity, and ILWIR handles RSVPs, check-ins and payment QR.",
  },
  {
    q: "Is ILWIR free to use?",
    a: "The app is free. Hosts may charge a session fee to cover pitch rental; you only pay what's listed.",
  },
];

export const Route = createFileRoute("/football-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Football Malaysia — Find & Host Pickup Games | ILWIR",
      description:
        "Find football & 7-a-side sessions across KL, Selangor, Johor and Penang. Join open games or host your own — prayer-aware, no ego, free to join.",
      sport: "Football",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Football"
      region="Malaysia"
      hero={{
        eyebrow: "FOOTBALL · MALAYSIA",
        title: "Football in Malaysia, without the group-chat chaos.",
        subtitle:
          "Find open football and 7-a-side sessions across KL, Selangor and Johor — or host your own pitch in two taps.",
      }}
      highlights={[
        {
          title: "Sessions near you",
          body: "Browse public football games on the discover map. Filter by time, skill and fee.",
        },
        {
          title: "Host in two taps",
          body: "Set the pitch, fee and capacity. ILWIR handles RSVPs, check-ins and payment QR.",
        },
        {
          title: "Prayer-aware",
          body: "Sessions never collide with maghrib or jumu'ah windows by default.",
        },
        {
          title: "Real community",
          body: "Club pages, leaderboards, and verified hosts — built for serious players.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Shah Alam",
        "Subang Jaya",
        "Klang",
        "Johor Bahru",
        "George Town",
        "Ipoh",
        "Kota Kinabalu",
        "Seremban",
      ]}
      faqs={FAQS}
    />
  ),
});
