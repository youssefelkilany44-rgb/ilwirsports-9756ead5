/**
 * Legacy /onboarding/gender — gender is now a mini-section inside Step 1 of the
 * unified /onboarding wizard. Redirect and hint the correct section.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/onboarding/gender")({
  beforeLoad: () => {
    throw redirect({ to: "/onboarding", search: { section: "gender" } });
  },
  head: () => ({
    meta: [
      { title: "Onboarding · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: () => null,
});
