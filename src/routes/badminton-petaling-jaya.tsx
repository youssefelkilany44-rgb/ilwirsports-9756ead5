import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/badminton-petaling-jaya";
const FAQS = [
  {
    q: "Where can I play badminton in Petaling Jaya?",
    a: "ILWIR lists badminton halls and open sessions across PJ — SS2, Damansara, Kelana Jaya, Bandar Utama, PJ State and Sunway. Open the discover map to see what's on tonight.",
  },
  {
    q: "How much is a badminton session in PJ?",
    a: "Most public ILWIR badminton sessions in PJ run RM12–RM25 per player. Hosts set the price based on court rental and shuttlecock cost.",
  },
  {
    q: "Can beginners join?",
    a: "Yes. Every session lists skill level (casual, intermediate, advanced) so you can pick games that match your level. Hosts can also tag sessions as beginner-friendly.",
  },
  {
    q: "Can I host my own PJ badminton session?",
    a: "Yes. Book your court at Setia City, KGPA, MBPJ Arena or any local hall, then post the session on ILWIR — we handle RSVPs and payment.",
  },
];

export const Route = createFileRoute("/badminton-petaling-jaya")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Badminton Petaling Jaya — Halls, Sessions & Players | ILWIR",
      description:
        "Find badminton sessions across Petaling Jaya — SS2, Damansara, Kelana Jaya, Bandar Utama, Sunway. Join open games or host your own. Free to join.",
      sport: "Badminton",
      region: "Petaling Jaya",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Badminton"
      region="Petaling Jaya"
      hero={{
        eyebrow: "BADMINTON · PETALING JAYA",
        title: "Badminton in PJ, no more WhatsApp roulette.",
        subtitle:
          "Open badminton sessions across SS2, Damansara, Kelana Jaya, Bandar Utama and Sunway. Join or host — skill-matched, prayer-aware.",
      }}
      highlights={[
        {
          title: "PJ halls on the map",
          body: "Setia City, KGPA, MBPJ Arena, Pickle Social — filter by neighborhood, time and skill.",
        },
        {
          title: "Skill-matched",
          body: "Casual, intermediate, advanced tags so you don't get smashed (or bored).",
        },
        {
          title: "Host in two taps",
          body: "Book a court, post the session, collect RSVPs and payments through ILWIR.",
        },
        {
          title: "No ego, no flakers",
          body: "Verified players, reputation scores, and check-ins reduce no-shows.",
        },
      ]}
      cities={[
        "SS2",
        "Damansara",
        "Kelana Jaya",
        "Bandar Utama",
        "PJ State",
        "Sunway",
        "Kota Damansara",
        "Mutiara Damansara",
        "TTDI",
        "Tropicana",
      ]}
      faqs={FAQS}
    />
  ),
});
