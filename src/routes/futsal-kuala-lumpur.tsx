import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/futsal-kuala-lumpur";
const FAQS = [
  {
    q: "Where can I play futsal in Kuala Lumpur?",
    a: "ILWIR lists futsal courts and open sessions across KL — Bangsar, Mont Kiara, Cheras, Setapak, KLCC and Sri Hartamas. Open the discover map to see what's on this week.",
  },
  {
    q: "How much does a futsal session cost in KL?",
    a: "Most public ILWIR sessions in Kuala Lumpur range from RM10–RM25 per player, depending on court and time. Hosts set the fee; you pay only what's listed.",
  },
  {
    q: "Can I host a futsal game in KL on ILWIR?",
    a: "Yes. Pick your court (Powerleague, Pickle Social Club, KLFA, etc.), set time, fee and capacity, and ILWIR handles RSVPs, check-ins and payment QR.",
  },
  {
    q: "Are prayer times respected?",
    a: "Yes. Sessions never collide with maghrib or jumu'ah windows by default — important for KL's Muslim-majority player base.",
  },
];

export const Route = createFileRoute("/futsal-kuala-lumpur")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Futsal Kuala Lumpur — Courts, Sessions & Hosts | ILWIR",
      description:
        "Find futsal sessions and courts across Kuala Lumpur — Bangsar, Mont Kiara, Cheras, Setapak, KLCC. Join open games or host your own. Free to join, prayer-aware.",
      sport: "Futsal",
      region: "Kuala Lumpur",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Futsal"
      region="Kuala Lumpur"
      hero={{
        eyebrow: "FUTSAL · KUALA LUMPUR",
        title: "Futsal in KL, without the group-chat chaos.",
        subtitle:
          "Open futsal sessions across Bangsar, Mont Kiara, Cheras, Setapak and KLCC. Join or host in two taps — prayer-aware, no ego.",
      }}
      highlights={[
        {
          title: "KL courts on the map",
          body: "Powerleague, Pickle Social, KLFA, The Cage — browse by neighborhood and time.",
        },
        {
          title: "Pay-per-game pricing",
          body: "Most KL futsal slots run RM10–RM25. No deposits, no commitment.",
        },
        {
          title: "Host in two taps",
          body: "Set court, fee, capacity. ILWIR handles invites, check-ins and QR payments.",
        },
        {
          title: "Prayer-aware scheduling",
          body: "Sessions auto-avoid maghrib and jumu'ah windows.",
        },
      ]}
      cities={[
        "Bangsar",
        "Mont Kiara",
        "Cheras",
        "Setapak",
        "KLCC",
        "Sri Hartamas",
        "Bukit Bintang",
        "Wangsa Maju",
        "Sentul",
        "Desa Park City",
      ]}
      faqs={FAQS}
    />
  ),
});
