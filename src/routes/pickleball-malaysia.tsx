import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/pickleball-malaysia";
const FAQS = [
  {
    q: "Where can I play pickleball in Malaysia?",
    a: "Pickleball is booming across KL, PJ, Penang and JB. ILWIR lists open sessions, courts and clubs near you.",
  },
  {
    q: "I'm a complete beginner — can I join?",
    a: "Yes. Filter for beginner sessions; many hosts run free intro games. Pickleball is one of the easiest sports to pick up.",
  },
  {
    q: "Can I host my own pickleball session?",
    a: "Yes. Pick the court, set the fee and capacity. ILWIR handles RSVPs, payment and check-in.",
  },
  {
    q: "Are pickleball clubs on ILWIR?",
    a: "Yes — clubs use ILWIR to manage members, run training, and accept membership and session payments.",
  },
];

export const Route = createFileRoute("/pickleball-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Pickleball Malaysia — Find Open Courts & Games | ILWIR",
      description:
        "Find pickleball sessions and clubs across Malaysia. Open courts in KL, PJ, Penang and JB. Beginner-friendly, free to join, premium experience.",
      sport: "Pickleball",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Pickleball"
      region="Malaysia"
      hero={{
        eyebrow: "PICKLEBALL · MALAYSIA",
        title: "Pickleball in Malaysia — open courts, every week.",
        subtitle:
          "Find open pickleball sessions, beginner intros and competitive games across KL, PJ, Penang and JB. Join tonight.",
      }}
      highlights={[
        {
          title: "Courts near you",
          body: "See every public pickleball session on the discover map. Filter by time, skill and price.",
        },
        {
          title: "Beginner-first",
          body: "Free intro sessions tagged 'beginner' — pick up a paddle and play in week one.",
        },
        {
          title: "Tournaments & ladders",
          body: "Clubs run weekly ladders and weekend tournaments through ILWIR — sign up in two taps.",
        },
        {
          title: "Made for Malaysia",
          body: "MYR pricing, local payment QR, prayer-aware scheduling — all built in.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Subang Jaya",
        "Shah Alam",
        "Cyberjaya",
        "George Town",
        "Johor Bahru",
        "Ipoh",
      ]}
      faqs={FAQS}
    />
  ),
});
