import { type ReactNode } from "react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { ErrorState } from "@/components/ui/empty-state";

/**
 * Renders children only when the current user is staff AND has opted into
 * Staff Lens. Non-staff users never see chips — even if they somehow set
 * the localStorage flag — because the hook is gated on a server fn role check.
 *
 * If `fallbackOnError` is set and the underlying status query errored
 * (typically a 401/403 from the server fn), renders a safe ErrorState
 * instead of silently hiding everything.
 */
export function StaffOnly({
  children,
  fallbackOnError = false,
}: {
  children: ReactNode;
  fallbackOnError?: boolean;
}) {
  const { enabled, isError } = useStaffLens() as {
    enabled: boolean;
    isError?: boolean;
  };
  if (isError && fallbackOnError) {
    return (
      <ErrorState
        title="Staff Lens unavailable"
        description="We couldn't verify your staff access. Try again shortly."
      />
    );
  }
  if (!enabled) return null;
  return <>{children}</>;
}

