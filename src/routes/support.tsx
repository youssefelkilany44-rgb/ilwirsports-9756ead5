import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/support" as never)({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: "/contact",
      search: location.search as never,
      hash: location.hash,
      replace: true,
    } as never);
  },
  head: () => ({ meta: [{ name: "robots", content: "noindex,nofollow" }] }),
});
