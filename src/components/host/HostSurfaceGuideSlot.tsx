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

  // If user is not authenticated, never render host guide
  if (!user) return null;

  // Never render on public recap or payment surfaces (T064)
  const isPublicOrPayment =
    /recap|payment|review|public/i.test(routePattern) ||
    (typeof window !== "undefined" &&
      /recap|payments|review/i.test(window.location.pathname));

  if (isPublicOrPayment) return null;

  // If explicit isHost is provided and false, do not render
  if (isHost === false) return null;

  return (
    <div className={"px-3 pt-3 sm:px-4 " + (className ?? "")}>
      <AdminSurfaceGuide routePattern={routePattern} />
    </div>
  );
}

export default HostSurfaceGuideSlot;
