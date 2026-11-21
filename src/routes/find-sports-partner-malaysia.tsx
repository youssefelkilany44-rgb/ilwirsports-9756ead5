import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/find-sports-partner-malaysia";
const FAQS = [
  {
    q: "How do I find sports partners in Malaysia?",
    a: "Open ILWIR SPORTS and check the current public listings for your sport and area. Review the time, fee, eligibility and host details before joining; availability changes by date.",
  },
  {
    q: "How do I find futsal kakis in KL?",
    a: "Use the ILWIR discovery filters for futsal and your preferred area. If no open game is listed, try another date or create a session for your community.",
  },
  {
    q: "Can I start my own sports group?",
    a: "Yes. Create a session with its sport, venue, time, capacity and any fee. The host can manage joining requests and the available payment and check-in options.",
  },
  {
    q: "Is ILWIR SPORTS safe?",
    a: "Check the organizer, venue, fees and session rules before committing. Verification and reviews vary between hosts; report concerning listings to ILWIR support.",
  },
];

export const Route = createFileRoute("/find-sports-partner-malaysia")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Find Sports Partner Malaysia — Join Open Games | ILWIR",
      description:
        "Looking for sports kakis in Malaysia? ILWIR connects you with futsal, badminton and padel players near you in KL, PJ, JB and Penang. Join free.",
      sport: "Sports",
      region: "Malaysia",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Sports"
      region="Malaysia"
      hero={{
        eyebrow: "SPORTS PARTNERS · MALAYSIA",
        title: "Stop waiting for kakis. Find your game now.",
        subtitle:
          "Browse sports sessions created by local hosts. Check the details and current availability before joining, or organize a game when none is listed.",
      }}
      highlights={[
        {
          title: "Discover local games",
          body: "Search published public games by sport, area and date. Joining depends on capacity, host rules and any eligibility requirements.",
        },
        {
          title: "No more group chat chaos",
          body: "See the session information and host's joining, check-in and payment options in one place before confirming.",
        },
        {
          title: "Check the organizer",
          body: "Read the host and venue information before joining. Verification status and community reviews may differ by organizer.",
        },
        {
          title: "All skill levels",
          body: "Read any skill-level notes provided by the host. Ask the organizer when the listing does not specify a level.",
        },
      ]}
      cities={[
        "Kuala Lumpur",
        "Petaling Jaya",
        "Subang Jaya",
        "Shah Alam",
        "Cheras",
        "Ampang",
        "Johor Bahru",
        "George Town",
        "Ipoh",
        "Melaka",
        "Cyberjaya",
        "Putrajaya",
      ]}
      faqs={FAQS}
    />
  ),
});
