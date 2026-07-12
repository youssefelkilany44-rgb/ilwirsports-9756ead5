import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/badminton-kuala-lumpur";
const FAQS = [
  {
    q: "Where can I play badminton in Kuala Lumpur?",
    a: "ILWIR lists courts and pickup badminton across KL — Bangsar, Setapak, Cheras, Mont Kiara and Sri Hartamas. Open the discover map to see what's on tonight.",
  },
  {
    q: "How much does a badminton session cost in KL?",
    a: "Most KL badminton sessions on ILWIR run RM10–RM25 per player. Hosts set the fee — you only pay what's listed.",
  },
  {
    q: "Can I host a badminton session in KL?",
    a: "Yes. Pick a court, set time, fee and capacity, and ILWIR handles RSVPs, check-ins and QR payments.",
  },
  {
    q: "Are prayer times respected?",
    a: "Yes — sessions never collide with maghrib or jumu'ah windows by default.",
  },
];

export const Route = createFileRoute("/badminton-kuala-lumpur")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Badminton Kuala Lumpur — Courts & Pickup Games | ILWIR",
      description:
        "Find badminton courts and pickup sessions in Kuala Lumpur — Bangsar, Setapak, Cheras, Mont Kiara. Join open games or host your own.",
      sport: "Badminton",
      region: "Kuala Lumpur",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Badminton"
      region="Kuala Lumpur"
      hero={{
        eyebrow: "BADMINTON · KUALA LUMPUR",
        title: "Badminton in KL, made simple.",
        subtitle:
          "Open pickup badminton across Kuala Lumpur. Join sessions or host your own — prayer-aware, premium, no group-chat chaos.",
      }}
      highlights={[
        {
          title: "Courts across KL",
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
