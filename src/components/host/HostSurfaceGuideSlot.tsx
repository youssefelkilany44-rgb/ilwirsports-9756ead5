/**
 * HostSurfaceGuideSlot — visible per-page guide slot for host_operator routes.
 *
 * Spec 028 T064: rendered ONLY for host role on host surfaces; hidden on
 * public recap / payment surfaces.
 */
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { useAuth } from "@/lib/auth";

interface Props {
  /** Canonical registry routePattern, e.g. "/sessions/$sessionId/host". */
  routePattern: string;
  className?: string;
  /** Explicit host flag if already known from the surface context. */
  isHost?: boolean;
}

export function HostSurfaceGuideSlot({ routePattern, className, isHost }: Props) {
  const { user } = useAuth();

  // Rendered ONLY for authenticated host role on host surfaces (T064)
  if (!user || isHost !== true) return null;

  // Never render on public recap, payment, or non-host surfaces (T064)
  const isHostSurface = /\/host(\/|$)/.test(routePattern);
  const isPublicOrPayment =
    /recap|payment|review|public/i.test(routePattern) ||
    (typeof window !== "undefined" &&
      /recap|payment|review/i.test(window.location.pathname));

  if (!isHostSurface || isPublicOrPayment) return null;

  return (
    <div className={"px-3 pt-3 sm:px-4 " + (className ?? "")}>
      <AdminSurfaceGuide routePattern={routePattern} />
    </div>
  );
}

export default HostSurfaceGuideSlot;
