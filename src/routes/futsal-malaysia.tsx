import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/futsal-malaysia";
const FAQS = [
  {
    q: "Where can I play futsal in Malaysia?",
    a: "ILWIR hosts and clubs run futsal sessions across Kuala Lumpur, Petaling Jaya, Shah Alam, Subang, Johor Bahru and Penang. Open the discover map to see what's on near you this week.",
  },
  {
    q: "How do I book or join a futsal session?",
    a: "Create a free ILWIR account, browse public sessions, and tap join. Hosts confirm spots, and prayer windows are respected by default.",
  },
  {
    q: "Can I host my own futsal session?",
    a: "Yes. Anyone can host on ILWIR — set the court, time, fee, gender and skill level, and we'll handle invites, check-ins and payment.",
  },
  {
    q: "Is ILWIR free to use?",
    a: "The app is free. Hosts can charge a session fee to cover court rental; players pay only what the host sets.",
  },
];

export const Route = createFileRoute("/futsal-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Futsal Malaysia — Find & Host Games | ILWIR",
      description:
        "Find futsal sessions across Kuala Lumpur, Petaling Jaya, Johor Bahru and Penang. Join open games or host your own — prayer-aware, no ego, free to join.",
      sport: "Futsal",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Futsal"
      region="Malaysia"
      hero={{
        eyebrow: "FUTSAL · MALAYSIA",
        title: "Futsal in Malaysia, without the group-chat chaos.",
        subtitle:
          "Find open futsal sessions across KL, PJ, Shah Alam, JB and Penang — or host your own court in two taps. Prayer-aware, premium, no ego.",
      }}
      highlights={[
        {
          title: "Sessions near you",
          body: "Browse public futsal games on the discover map. Filter by time, skill, gender and price.",
        },
        {
          title: "Host in two taps",
          body: "Set the court, fee and capacity. ILWIR handles RSVPs, check-ins and payment QR.",
        },
        {
          title: "Prayer-aware",
          body: "Sessions never collide with maghrib or jumu'ah windows by default. Play with peace of mind.",
        },
        {
          title: "Real community",
          body: "Club pages, leaderboards, and verified hosts — built for serious players, not chat-group spam.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Shah Alam",
        "Subang Jaya",
        "Cyberjaya",
        "Putrajaya",
        "Johor Bahru",
        "George Town",
        "Ipoh",
        "Kota Kinabalu",
      ]}
      faqs={FAQS}
    />
  ),
});
