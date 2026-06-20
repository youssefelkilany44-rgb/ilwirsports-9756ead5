import { useStaffLens } from "@/hooks/use-staff-lens";
import type { StaffPermissions } from "@/lib/staff-lens.functions";

/**
 * Returns the current user's staff permission matrix.
 *
 * Permissions are derived server-side from role (admin = all, moderator =
 * soft-moderation only, non-staff = all false). The values returned here are
 * used for UX gating (disabled + tooltip on staff chip buttons). All
 * permissions are ALSO enforced server-side in every staff server fn — never
 * trust this hook for security.
 */
export function useStaffPermissions(): StaffPermissions & {
  isAdmin: boolean;
  isModerator: boolean;
  /** Helper: returns a tooltip string when permission missing, null otherwise. */
  reasonFor: (key: keyof StaffPermissions) => string | null;
} {
  const { permissions, isAdmin, isModerator } = useStaffLens();

  const reasonFor = (key: keyof StaffPermissions): string | null => {
    if (permissions[key]) return null;
    if (!isAdmin && !isModerator) return "Staff role required";
    return "Requires admin role";
  };

  return { ...permissions, isAdmin, isModerator, reasonFor };
}
