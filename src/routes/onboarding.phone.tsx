/**
 * Legacy /onboarding/phone — phone is now part of Step 2 of the unified /onboarding
 * wizard (the canonical normalizeToE164 validator + AI-call consent copy
 * live inside the in-flow PhoneStep). Redirect any deep links into the
 * single flow. Settings keeps its own edit screen at /settings/phone.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/onboarding/phone")({
  beforeLoad: ({ search }) => {
    const next = (search as { next?: string } | undefined)?.next;
    if (next && next.startsWith("/settings")) {
      // Re-verify / change number from Settings → keep landing on Settings.
      throw redirect({ to: next as never });
    }
    throw redirect({ to: "/onboarding", search: { section: "phone" } });
  },
  head: () => ({
    meta: [
      { title: "Onboarding · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: () => null,
});
