import { type ReactNode } from "react";
import { useStaffLens } from "@/hooks/use-staff-lens";

/**
 * Renders children only when the current user is staff AND has opted into
 * Staff Lens. Non-staff users never see chips — even if they somehow set
 * the localStorage flag — because the hook is gated on a server fn role check.
 */
export function StaffOnly({ children }: { children: ReactNode }) {
  const { enabled } = useStaffLens();
  if (!enabled) return null;
  return <>{children}</>;
}
