import { createFileRoute } from "@tanstack/react-router";
import { Route as PlayRoute } from "./play";

/**
 * "/" is the public home.
 *
 * Before this route existed the only thing answering "/" was
 * public/index.html, the Capacitor native shell, which sent every visitor to
 * https://ilwirsports.app/?source=native. On the Worker that is a loop,
 * because the shell is served by the same Worker it redirects to.
 *
 * The home page and /play are the same page, so the root route renders the
 * play route's own component rather than a second copy: one implementation,
 * no drift. Both URLs declare a canonical pointing at "/" so search sees a
 * single home URL rather than duplicate content.
 */
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ILWIR SPORTS — Faith-First Sports App Malaysia" },
      {
        name: "description",
        content:
          "Join Muslim athletes on ILWIR SPORTS — Malaysia's prayer-aware sports community. Find futsal, badminton & padel sessions in KL. Free to join.",
      },
      { name: "robots", content: "index, follow" },
      { property: "og:url", content: "https://ilwirsports.app/" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/" }],
  }),
  component: PlayRoute.options.component,
});
