import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/sports-app-malaysia";
const FAQS = [
  {
    q: "What is the best sports app in Malaysia?",
    a: "ILWIR SPORTS is Malaysia's premium faith-first sports app — find futsal, badminton, padel and pickleball sessions near you, host your own games, and run your club. Free to download, no app store required.",
  },
  {
    q: "Is ILWIR SPORTS free?",
    a: "Yes — free to download and join. Hosts set a small session fee to cover court rental, split between players. The app is always free.",
  },
  {
    q: "Which sports are on ILWIR SPORTS?",
    a: "Futsal, football, badminton, padel, pickleball, basketball, volleyball, running and more — anything you can host on a court or pitch in Malaysia.",
  },
  {
    q: "How do I download the ILWIR SPORTS app?",
    a: "Visit ilwirsports.app on your phone and tap Install. ILWIR is a Progressive Web App — no app store, no waiting. Works on iPhone and Android.",
  },
];

export const Route = createFileRoute("/sports-app-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Best Sports App Malaysia 2026 — Find Games Free | ILWIR",
      description:
        "ILWIR SPORTS is Malaysia's faith-first sports community app. Find futsal, badminton, padel sessions near you. Host games, join clubs, run tournaments. Free download.",
      sport: "Sports",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Sports"
      region="Malaysia"
      hero={{
        eyebrow: "SPORTS APP · MALAYSIA",
        title: "The sports app Malaysia has been waiting for.",
        subtitle:
          "Find a game. Host a session. Run your club. All in one place — prayer-aware, free to join, built for Malaysian athletes.",
      }}
      highlights={[
        {
          title: "Find games near you",
          body: "Open the discover map and see every public session happening this week in your city. Filter by sport, time and skill level.",
        },
        {
          title: "Host in two taps",
          body: "Set the court, fee and capacity. ILWIR handles RSVPs, check-ins and payment QR automatically.",
        },
        {
          title: "Clubs & tournaments",
          body: "Run your club or tournament with member management, brackets, payments and chat all built in.",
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
