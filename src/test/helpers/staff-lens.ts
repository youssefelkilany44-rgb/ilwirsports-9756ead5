/**
 * Shared test helper: toggle the staff-lens kill switch consistently
 * across Staff Lens UI tests. Centralizes the `useStaffLens` mock shape
 * so individual specs no longer duplicate `mockReturnValue({...})` boilerplate.
 *
 * Usage:
 *   vi.mock("@/hooks/use-staff-lens", () => ({ useStaffLens: vi.fn() }));
 *   import { useStaffLens } from "@/hooks/use-staff-lens";
 *   import { setStaffLens } from "@/test/helpers/staff-lens";
 *
 *   setStaffLens(useStaffLens, { enabled: true });
 *   setStaffLens(useStaffLens, { killSwitchEnabled: false }); // trip switch
 */
import type { Mock } from "vitest";

export type StaffLensTestState = Partial<{
  enabled: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  killSwitchEnabled: boolean;
  isError: boolean;
  loading: boolean;
  actionsToday: number;
}>;

const DEFAULTS = {
  enabled: false,
  isStaff: false,
  isAdmin: false,
  isModerator: false,
  killSwitchEnabled: true,
  isError: false,
  loading: false,
  actionsToday: 0,
  permissions: {
    canSeeFlags: false,
    canResolveFlags: false,
    canFreezeUser: false,
    canVerifyHost: false,
  },
  toggle: () => {},
  setEnabled: () => {},
};

export function setStaffLens(
  hook: unknown,
  overrides: StaffLensTestState = {},
) {
  (hook as Mock).mockReturnValue({ ...DEFAULTS, ...overrides });
}

/** Convenience: authorized staff with lens ON. */
export function asAuthorizedStaff(hook: unknown, extra: StaffLensTestState = {}) {
  setStaffLens(hook, {
    enabled: true,
    isStaff: true,
    isAdmin: true,
    killSwitchEnabled: true,
    ...extra,
  });
}

/** Convenience: trip global kill switch on a previously-authorized staffer. */
export function tripKillSwitch(hook: unknown) {
  setStaffLens(hook, {
    enabled: false,
    isStaff: true,
    isAdmin: true,
    killSwitchEnabled: false,
  });
}
