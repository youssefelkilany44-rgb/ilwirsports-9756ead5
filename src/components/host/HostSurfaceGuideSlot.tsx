/**
 * R162: Host Open Guide / Surface Guide cards removed across Host screens.
 */
export interface HostSurfaceGuideSlotProps {
  routePattern?: string;
  isHost?: boolean;
  tab?: string;
  surfaceId?: string;
  className?: string;
  [key: string]: unknown;
}

export function HostSurfaceGuideSlot(_props: HostSurfaceGuideSlotProps) {
  return null;
}

export default HostSurfaceGuideSlot;
