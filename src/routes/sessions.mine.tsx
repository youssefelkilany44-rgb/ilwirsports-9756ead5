import { createFileRoute, redirect } from "@tanstack/react-router";

// The dedicated "Your Sessions" hub was removed. This route now redirects
// any direct visit (or stale link) back to the main /sessions list while
// preserving the highlight query param so the originally-highlighted
// session card still scrolls into view.
export const Route = createFileRoute("/sessions/mine")({
  validateSearch: (s: Record<string, unknown>) => ({
    tab: typeof s.tab === "string" ? s.tab : undefined,
    highlight: typeof s.highlight === "string" ? s.highlight : undefined,
  }),
  beforeLoad: ({ search }) => {
    const next: { highlight?: string; tab?: string } = {};
    if (search.highlight) next.highlight = search.highlight;
    if (search.tab) next.tab = search.tab;
    throw redirect({ to: "/sessions", search: next, replace: true });
  },
});
