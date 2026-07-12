import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/football-selangor";
const FAQS = [
  {
    q: "Where can I play football in Selangor?",
    a: "ILWIR lists pitches and pickup football across PJ, Shah Alam, Subang, Klang and Cyberjaya. Browse the discover map for what's on this week.",
  },
  {
    q: "How much does a football session cost in Selangor?",
    a: "Most Selangor football sessions on ILWIR run RM15–RM35 per player. Hosts set the fee — you only pay what's listed.",
  },
  {
    q: "Can I host a football game in Selangor?",
    a: "Yes. Pick a pitch, set kick-off, fee and capacity, and ILWIR handles RSVPs, check-ins and QR payments.",
  },
  {
    q: "Are prayer times respected?",
    a: "Yes — sessions never collide with maghrib or jumu'ah windows by default.",
  },
];

export const Route = createFileRoute("/football-selangor")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Football Selangor — Pickup Games & Pitches | ILWIR",
      description:
        "Find football sessions and pitches across Selangor — PJ, Shah Alam, Subang, Klang, Cyberjaya. Join open games or host with ILWIR.",
      sport: "Football",
      region: "Selangor",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Football"
      region="Selangor"
      hero={{
        eyebrow: "FOOTBALL · SELANGOR",
        title: "Football across Selangor, in two taps.",
        subtitle:
          "Open pickup football across PJ, Shah Alam, Subang and Klang. Join sessions or host your own.",
      }}
      highlights={[
        {
          title: "Pitches statewide",
          body: "PJ, Shah Alam, Subang, Cyberjaya, Klang — all on one map.",
        },
        { title: "Verified hosts", body: "Real organisers with attendance history and ratings." },
        { title: "Prayer-aware", body: "No clashes with maghrib or jumu'ah by default." },
        { title: "Pay via QR", body: "Hosts collect fees through ILWIR's checkout — no chasing." },
      ]}
      cities={[
        "Petaling Jaya",
        "Shah Alam",
        "Subang Jaya",
        "Cyberjaya",
        "Putrajaya",
        "Klang",
        "Ampang",
        "Kajang",
      ]}
      faqs={FAQS}
    />
  ),
});
