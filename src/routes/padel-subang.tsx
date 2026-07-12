import { createFileRoute } from "@tanstack/react-router";
import { SportLanding } from "@/components/seo/SportLanding";
import { buildSeoLandingHead } from "@/lib/seo-landing-meta";

const PATH = "/padel-subang";
const FAQS = [
  {
    q: "Where can I play padel in Subang?",
    a: "ILWIR lists padel sessions at Subang's growing club scene — Pickle Social Club, RAKET, Padel Nation and other venues across Subang Jaya, USJ and Subang 2.",
  },
  {
    q: "How much is a padel session in Subang?",
    a: "Padel court rental in Subang runs roughly RM120–RM200/hr split four ways, so per-player cost is usually RM30–RM50. ILWIR hosts set the exact fee.",
  },
  {
    q: "Is padel beginner-friendly?",
    a: "Very. Padel is one of the easiest racquet sports to start. Sessions are tagged by skill so beginners can join games at their level.",
  },
  {
    q: "Can I host a padel session in Subang?",
    a: "Yes. Book a court, post the session on ILWIR, and we'll fill the four spots — RSVPs, check-ins and payment QR handled.",
  },
];

export const Route = createFileRoute("/padel-subang")({
  head: () =>
    buildSeoLandingHead({
      path: PATH,
      title: "Padel Subang — Clubs, Sessions & Hosts | ILWIR",
      description:
        "Find padel sessions across Subang Jaya, USJ and Subang 2. Join open 4-player games or host your own court — skill-matched, free to join.",
      sport: "Padel",
      region: "Subang",
      faqs: FAQS,
    }),
  component: () => (
    <SportLanding
      sport="Padel"
      region="Subang"
      hero={{
        eyebrow: "PADEL · SUBANG",
        title: "Padel in Subang, four players in two taps.",
        subtitle:
          "Open padel sessions across Pickle Social, RAKET and Padel Nation. Join or host — skill-matched, no group-chat scramble.",
      }}
      highlights={[
        {
          title: "Subang clubs on the map",
          body: "Pickle Social Club, RAKET, Padel Nation — browse by court and time slot.",
        },
        {
          title: "Four spots, fast",
          body: "Padel needs exactly four — ILWIR fills your court so you never cancel for a no-show.",
        },
        {
          title: "Skill-matched games",
          body: "Beginner, intermediate, advanced tags keep games competitive and fun.",
        },
        {
          title: "Split the court",
          body: "Hosts can split court rental across players automatically with QR payments.",
        },
      ]}
      cities={[
        "Subang Jaya",
        "USJ",
        "Subang 2",
        "Sunway",
        "Bandar Sunway",
        "Glenmarie",
        "Ara Damansara",
        "Puchong",
      ]}
      faqs={FAQS}
    />
  ),
});
