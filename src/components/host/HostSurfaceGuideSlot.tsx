/**
 * HostSurfaceGuideSlot — visible per-page guide slot for host_operator routes.
 *
 * Renders the shared AdminSurfaceGuide against the current host route pattern
 * from the canonical ADMIN_OPERATIONS_REGISTRY. This is the runtime wiring
 * that turns a host route from `compact_only` (registry-only) into a route
 * where the guide is actually visible on the page.
 *
 * One component. One registry entry per route. No duplicated JSX per file.
 */
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

interface Props {
  /** Canonical registry routePattern, e.g. "/sessions/$sessionId/host". */
  routePattern: string;
  className?: string;
}

export function HostSurfaceGuideSlot({ routePattern, className }: Props) {
  return (
    <div className={"px-3 pt-3 sm:px-4 " + (className ?? "")}>
      <AdminSurfaceGuide routePattern={routePattern} />
    </div>
  );
}

export default HostSurfaceGuideSlot;
