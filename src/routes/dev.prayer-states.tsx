import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy } from "react";

/**
 * Dev-only route used to capture the three prayer card states.
 *
 * The import sits inside `import.meta.env.DEV`, which Vite replaces with a
 * literal at build time, so a production build contains no reference to the
 * harness module at all — this is a build-time flag, not a runtime check.
 * The whole file is deleted once the captures are reviewed.
 */
const Harness = import.meta.env.DEV
  ? lazy(() => import("@/dev/PrayerStatesHarness"))
  : null;

export const Route = createFileRoute("/dev/prayer-states")({
  component: () =>
    Harness ? (
      <Suspense fallback={null}>
        <Harness />
      </Suspense>
    ) : null,
});
