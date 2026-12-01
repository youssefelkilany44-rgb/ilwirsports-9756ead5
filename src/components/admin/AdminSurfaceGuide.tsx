/**
 * R162: All Open Guide / Surface Guide UI cards have been removed from Admin screens.
 * Component signature is preserved as a headless no-op so route imports stay clean
 * while `admin-operations-registry.ts` remains available for registry/coverage tests.
 */
export interface AdminSurfaceGuideProps {
  routePattern?: string;
  entryId?: string;
  compact?: boolean;
  className?: string;
  [key: string]: unknown;
}

export function AdminSurfaceGuide(_props: AdminSurfaceGuideProps) {
  return null;
}

export default AdminSurfaceGuide;
