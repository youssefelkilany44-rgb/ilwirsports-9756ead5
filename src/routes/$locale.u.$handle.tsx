/**
 * Locale-prefixed user profile — `/{lang}-{country}/u/{handle}`.
 *
 * Profiles are language-neutral, so we keep a single canonical surface
 * at /u/{handle} and 301-equivalent forward locale-prefixed entries.
 * This avoids duplicate content while still letting external links
 * carry a locale segment for analytics / discovery.
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$locale/u/$handle")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/u/$handle", params: { handle: params.handle } });
  },
  component: () => null,
});
