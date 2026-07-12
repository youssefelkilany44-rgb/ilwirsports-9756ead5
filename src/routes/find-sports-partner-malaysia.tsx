import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/find-sports-partner-malaysia";
const FAQS = [
  {
    q: "How do I find sports partners in Malaysia?",
    a: "Open ILWIR SPORTS, browse public sessions near you, and tap join. Meet players in your area at your skill level instantly — no group chat chaos.",
  },
  {
    q: "How do I find futsal kakis in KL?",
    a: "Use the ILWIR discover map, filter by futsal, and see every public session this week in KL and PJ. Most sessions welcome new players.",
  },
  {
    q: "Can I start my own sports group?",
    a: "Yes — host your own session in 2 taps. Set the sport, venue, time and fee. ILWIR handles RSVPs, check-in QR and payment splitting.",
  },
  {
    q: "Is ILWIR SPORTS safe?",
    a: "All hosts are verified. Sessions have ratings and reviews. The community is moderated with strict respect guidelines — no ego, just sport.",
  },
];

export const Route = createFileRoute("/find-sports-partner-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Find Sports Partner Malaysia — Join Open Games | ILWIR",
      description:
        "Looking for sports kakis in Malaysia? ILWIR connects you with futsal, badminton and padel players near you in KL, PJ, JB and Penang. Join free.",
      sport: "Sports",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Sports"
      region="Malaysia"
      hero={{
        eyebrow: "SPORTS PARTNERS · MALAYSIA",
        title: "Stop waiting for kakis. Find your game now.",
        subtitle:
          "Browse open futsal, badminton, padel and pickleball sessions near you. Join, pay, play — no group chat chaos, no wasted weekends.",
      }}
      highlights={[
        {
          title: "Find kakis instantly",
          body: "Every public session on ILWIR is open to join. Find futsal, badminton, padel and more near you this week.",
        },
        {
          title: "No more group chat chaos",
          body: "RSVPs, check-ins, payments handled automatically. You just show up and play.",
        },
        {
          title: "Verified hosts",
          body: "Every session host is verified. Ratings, reviews and community trust built in.",
        },
        {
          title: "All skill levels",
          body: "Sessions are labelled beginner, intermediate or competitive. Find your exact level.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Subang Jaya",
        "Shah Alam",
        "Cheras",
        "Ampang",
        "Johor Bahru",
        "George Town",
        "Ipoh",
        "Melaka",
        "Cyberjaya",
        "Putrajaya",
      ]}
      faqs={FAQS}
    />
  ),
});
