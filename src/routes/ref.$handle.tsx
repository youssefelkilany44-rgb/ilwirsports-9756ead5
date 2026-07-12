/**
 * /ref/<handle> — referral capture.
 *
 * Stores the referring handle in localStorage (`ilwir.ref`) so signup +
 * first-join analytics can attribute community-builder credit, then
 * redirects the visitor straight to the home landing. No DB write here —
 * the actual attribution happens when a downstream action consumes the
 * stored ref code.
 */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { track } from "@/lib/analytics";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/ref/$handle")({
  head: ({ params }) => ({
    meta: [
      { title: `Invited by @${params.handle} — ${APP_BRAND}` },
      { name: "description", content: `Join ${APP_BRAND} on @${params.handle}'s invite.` },
      { property: "og:title", content: `@${params.handle} invited you to ${APP_BRAND}` },
      {
        property: "og:description",
        content: "A premium, prayer-aware sports community. No Ego. Just ILWIR.",
      },
      { property: "og:url", content: shareUrl.ref(params.handle) },
    ],
    links: [{ rel: "canonical", href: shareUrl.ref(params.handle) }],
  }),
  component: ReferralCapture,
});

function ReferralCapture() {
  const { handle } = Route.useParams();
  useEffect(() => {
    try {
      localStorage.setItem("ilwir.ref", JSON.stringify({ handle, capturedAt: Date.now() }));
      track("ref.captured", { handle });
    } catch {
      /* private mode — ignore */
    }
  }, [handle]);
  return <Navigate to="/" />;
}
