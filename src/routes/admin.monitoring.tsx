import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * Top-level alias that points at the canonical monitoring surface under
 * /admin/notifications/monitoring. Keeps any existing /admin/monitoring
 * links working without duplicating the implementation.
 */
export const Route = createFileRoute("/admin/monitoring")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/notifications/monitoring" as never });
  },
});
