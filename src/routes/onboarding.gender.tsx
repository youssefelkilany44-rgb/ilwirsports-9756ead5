/**
 * Legacy /onboarding/gender — gender is now Step 5 of the unified /onboarding
 * wizard. Redirect any deep links into the single flow.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/onboarding/gender")({
  beforeLoad: () => {
    throw redirect({ to: "/onboarding" });
  },
  head: () => ({
    meta: [
      { title: "Onboarding · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: () => null,
});
