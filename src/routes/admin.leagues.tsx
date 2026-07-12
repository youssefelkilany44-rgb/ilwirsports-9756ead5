import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/leagues")({
  head: () => ({
    meta: [{ title: "Leagues · ILWIR Admin" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: () => <Outlet />,
});
