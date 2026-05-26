import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/sports-malaysia";
const FAQS = [
  {
    q: "What is ILWIR Sports?",
    a: "ILWIR is a premium, prayer-aware sports app for Malaysia — find futsal, badminton, padel, pickleball, basketball and more, host your own sessions, run clubs and tournaments.",
  },
  {
    q: "Which sports are on ILWIR?",
    a: "Futsal, football, badminton, padel, pickleball, basketball, volleyball, running and more — anything you can host on a court or pitch in Malaysia.",
  },
  {
    q: "Is ILWIR only for Muslim athletes?",
    a: "No — anyone can join. Sessions are prayer-aware by default (no clashes with maghrib or jumu'ah), but everyone is welcome on every court.",
  },
  {
    q: "How much does it cost?",
    a: "Free to download and join. Hosts set their own session fee to cover court rental — usually a small split between players.",
  },
];

export const Route = createFileRoute("/sports-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Sports in Malaysia — Find Games Near You | ILWIR",
      description:
        "ILWIR is Malaysia's premium sports community. Find futsal, badminton, padel, pickleball and basketball sessions near you in KL, PJ, Penang and JB. Free to join.",
      sport: "Sports",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Sports"
      region="Malaysia"
      hero={{
        eyebrow: "SUKAN · MALAYSIA",
        title: "Every sport. Every week. Across Malaysia.",
        subtitle:
          "Futsal, badminton, padel, pickleball, basketball and more — find open sessions near you, host your own, run your club. Premium, prayer-aware, no ego.",
      }}
      highlights={[
        {
          title: "Sports near you",
          body: "Open the discover map and see every public session happening this week in your city.",
        },
        {
          title: "Host anything",
          body: "Two taps to publish a session — court, time, fee, capacity. ILWIR handles the rest.",
        },
        {
          title: "Clubs & tournaments",
          body: "Run your club or tournament with member management, brackets, payments and chat built in.",
        },
        {
          title: "Built for Malaysia",
          body: "MYR pricing, payment QR, prayer-aware scheduling, KL/PJ/Penang/JB venue presets.",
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
        "Melaka",
        "Kota Kinabalu",
        "Kuching",
      ]}
      faqs={FAQS}
    />
  ),
});
