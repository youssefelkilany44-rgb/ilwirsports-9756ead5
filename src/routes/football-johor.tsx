import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/football-johor";
const FAQS = [
  {
    q: "Where can I play football in Johor?",
    a: "ILWIR lists pitches and pickup football across Johor Bahru and nearby towns. Browse the discover map for what's on this week.",
  },
  {
    q: "How much does a football session cost in Johor?",
    a: "Most Johor football sessions on ILWIR run RM15–RM35 per player. Hosts set the fee — you only pay what's listed.",
  },
  {
    q: "Can I host a football game in Johor?",
    a: "Yes. Pick a pitch, set kick-off, fee and capacity, and ILWIR handles RSVPs, check-ins and QR payments.",
  },
  {
    q: "Are prayer times respected?",
    a: "Yes — sessions never collide with maghrib or jumu'ah windows by default.",
  },
];

export const Route = createFileRoute("/football-johor")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Football Johor — Pickup Games & Pitches | ILWIR",
      description:
        "Find football sessions and pitches across Johor — Johor Bahru and beyond. Join open games or host your own with ILWIR.",
      sport: "Football",
      region: "Johor",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Football"
      region="Johor"
      hero={{
        eyebrow: "FOOTBALL · JOHOR",
        title: "Football across Johor, in two taps.",
        subtitle:
          "Open pickup football across Johor Bahru and beyond. Join sessions or host your own.",
      }}
      highlights={[
        { title: "Pitches across Johor", body: "JB and surrounding towns — all on one map." },
        { title: "Verified hosts", body: "Real organisers with attendance history and ratings." },
        { title: "Prayer-aware", body: "No clashes with maghrib or jumu'ah by default." },
        { title: "Pay via QR", body: "Hosts collect fees through ILWIR's checkout — no chasing." },
      ]}
      cities={["Johor Bahru"]}
      faqs={FAQS}
    />
  ),
});
