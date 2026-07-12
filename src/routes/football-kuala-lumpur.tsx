import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/football-kuala-lumpur";
const FAQS = [
  {
    q: "Where can I play football in Kuala Lumpur?",
    a: "ILWIR lists pitches and pickup football sessions across KL — Bangsar, Setapak, Cheras, Mont Kiara and beyond. Browse the discover map for what's on tonight.",
  },
  {
    q: "How much does a football session cost in KL?",
    a: "Most public KL football sessions on ILWIR run RM15–RM40 per player. Hosts set the fee — you only pay what's listed.",
  },
  {
    q: "Can I host a football game in KL?",
    a: "Yes. Pick a pitch, set kick-off, fee and capacity, and ILWIR handles RSVPs, check-ins and QR payments.",
  },
  {
    q: "Are prayer times respected?",
    a: "Yes — sessions never collide with maghrib or jumu'ah windows by default.",
  },
];

export const Route = createFileRoute("/football-kuala-lumpur")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Football Kuala Lumpur — Pickup Games & Pitches | ILWIR",
      description:
        "Find football sessions and pitches in Kuala Lumpur — Bangsar, Setapak, Cheras, Mont Kiara. Join open games or host your own with ILWIR.",
      sport: "Football",
      region: "Kuala Lumpur",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Football"
      region="Kuala Lumpur"
      hero={{
        eyebrow: "FOOTBALL · KUALA LUMPUR",
        title: "Football in KL, made simple.",
        subtitle:
          "Open pickup football across Kuala Lumpur. Join sessions or host your own — prayer-aware, premium, no group-chat chaos.",
      }}
      highlights={[
        {
          title: "Pitches across KL",
          body: "Bangsar, Mont Kiara, Setapak, Cheras, Sri Hartamas — all on one map.",
        },
        { title: "Verified hosts", body: "Real organisers with attendance history and ratings." },
        { title: "Prayer-aware", body: "No clashes with maghrib or jumu'ah by default." },
        { title: "Pay via QR", body: "Hosts collect fees through ILWIR's checkout — no chasing." },
      ]}
      cities={["Bangsar", "Mont Kiara", "Setapak", "Cheras", "Sri Hartamas", "Damansara", "Ampang"]}
      faqs={FAQS}
    />
  ),
});
