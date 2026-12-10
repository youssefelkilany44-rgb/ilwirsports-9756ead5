import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/muslim-sports-app";
const FAQS = [
  {
    q: "What makes ILWIR a Muslim sports app?",
    a: "ILWIR is built on 5 pillars: Iman, Leadership, Workrate, Ikhlas, Respect. Sessions are prayer-aware by default — never clashing with maghrib, asar or jumu'ah prayer times. Deen and sport, together.",
  },
  {
    q: "Does ILWIR show prayer times?",
    a: "Yes — the Deen tab includes prayer times, Qibla direction, and Ramadan tools. It is the only sports app built with your faith in mind.",
  },
  {
    q: "Can non-Muslims join ILWIR?",
    a: "Absolutely. Everyone is welcome on every court. The faith-aware features are built-in extras, but the community is open to all.",
  },
  {
    q: "Is ILWIR available outside Malaysia?",
    a: "Yes — ILWIR works in any country. The community is currently strongest in Malaysia, with global expansion in progress. Muslim athletes in the UK, UAE, Indonesia and beyond already use it.",
  },
];

export const Route = createFileRoute("/muslim-sports-app")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Muslim Sports App — Prayer-Aware Community | ILWIR SPORTS",
      description:
        "ILWIR SPORTS is the world's first prayer-aware sports app. Find futsal, badminton & padel sessions. Join Muslim athletes worldwide. Free download.",
      sport: "Sports",
      region: "Muslim Community",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Sports"
      region="Muslim Community"
      introParagraph={
        <>
          For families memorising together, <a href="/blog/25-quranic-duas-kids-free-pdf-guide" className="underline">25 Quranic duas for kids</a> is available as a structured free PDF.
        </>
      }
      hero={{
        eyebrow: "IMAN · LEADERSHIP · WORKRATE · IKHLAS · RESPECT",
        title: "Play sports. Keep your deen.",
        subtitle:
          "The world's first prayer-aware sports community. Find games that respect your prayer times, host sessions with your brotherhood, and build your club — on one platform.",
      }}
      highlights={[
        {
          title: "Prayer-aware scheduling",
          body: "Sessions automatically avoid maghrib, asar and jumu'ah windows. Play without compromise.",
        },
        {
          title: "5 Pillars of ILWIR",
          body: "Iman · Leadership · Workrate · Ikhlas · Respect. These are how every player on ILWIR carries themselves.",
        },
        {
          title: "Brotherhood & sisterhood",
          body: "Real community. Club rooms, session chats, leaderboards. Your sports circle, all in one place.",
        },
        {
          title: "Global Muslim athletes",
          body: "From KL to London to Dubai. The community is worldwide and growing.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Johor Bahru",
        "George Town",
        "Dubai",
        "London",
        "Istanbul",
        "Jakarta",
        "Singapore",
        "Riyadh",
        "Cairo",
        "Birmingham",
      ]}
      faqs={FAQS}
    />
  ),
});
