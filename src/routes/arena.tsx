/** Session-independent scoreboard: public, client-side, no staff data. */
import { createFileRoute } from "@tanstack/react-router";
import { StandaloneArenaPage } from "@/components/arena/StandaloneArenaPage";

export const Route = createFileRoute("/arena")({
  head: () => ({
    meta: [
      { title: "ILWIR Arena — Free Offline Timer & Scoreboard" },
      { name: "description", content: "Start a match anywhere with the free standalone ILWIR Arena timer and scoreboard. Works offline after setup." },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/arena" }],
  }),
  component: StandaloneArenaPage,
});
