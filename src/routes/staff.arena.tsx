/** Preserve the legacy staff URL and its role gate. Public players use /arena. */
import { createFileRoute } from "@tanstack/react-router";
import { requireStaffClient } from "@/lib/require-staff-client";
import { StandaloneArenaPage } from "@/components/arena/StandaloneArenaPage";

export const Route = createFileRoute("/staff/arena")({
  beforeLoad: () => requireStaffClient(),
  head: () => ({
    meta: [
      { title: "ILWIR Arena — Staff shortcut" },
      { name: "description", content: "Staff shortcut to the standalone ILWIR Arena scoreboard." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: StandaloneArenaPage,
});
