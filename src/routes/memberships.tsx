import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/memberships")({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/membership",
      search: location.search as never,
      hash: location.hash,
      replace: true,
    } as never);
  },
  head: () => ({ meta: [{ name: "robots", content: "noindex,nofollow" }] }),
});
