import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/badminton-malaysia";
const FAQS = [
  {
    q: "Where can I play badminton in Malaysia?",
    a: "ILWIR hosts run badminton sessions across Kuala Lumpur, Petaling Jaya, Shah Alam, Penang and Johor Bahru. Browse the discover map to see open courts this week.",
  },
  {
    q: "How do I find badminton partners on ILWIR?",
    a: "Open the discover tab, filter by badminton and your skill level, and join any public session. Hosts confirm spots and message details.",
  },
  {
    q: "Can clubs and academies use ILWIR?",
    a: "Yes — clubs can run recurring training, manage members, post sessions and accept payment all from one dashboard.",
  },
  {
    q: "What does it cost?",
    a: "ILWIR is free to join. Hosts set a per-session fee (usually just court rental split between players).",
  },
];

export const Route = createFileRoute("/badminton-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Badminton Malaysia — Find Games & Partners | ILWIR",
      description:
        "Find badminton sessions and partners across Malaysia — KL, PJ, Penang, JB. Join open courts or host your own. Free to join, prayer-aware, premium.",
      sport: "Badminton",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Badminton"
      region="Malaysia"
      hero={{
        eyebrow: "BADMINTON · MALAYSIA",
        title: "Badminton games across Malaysia — without the WhatsApp mess.",
        subtitle:
          "Find open courts, join sessions, and meet badminton partners across KL, PJ, Penang and JB. Built for serious players who pray on time.",
      }}
      highlights={[
        {
          title: "Open courts near you",
          body: "Filter sessions by skill, gender, court type and price — see who's playing tonight.",
        },
        {
          title: "Singles, doubles, mixed",
          body: "Hosts tag format so you only see the games that match how you play.",
        },
        {
          title: "Clubs & academies",
          body: "Recurring training, member management, attendance and fees — all in one dashboard.",
        },
        {
          title: "Built for Malaysia",
          body: "Ringgit pricing, MYR payment QR, KL/PJ/Penang/JB venue presets — ready out of the box.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Shah Alam",
        "Subang Jaya",
        "George Town",
        "Johor Bahru",
        "Ipoh",
        "Melaka",
        "Kuching",
        "Kota Kinabalu",
      ]}
      faqs={FAQS}
    />
  ),
});
