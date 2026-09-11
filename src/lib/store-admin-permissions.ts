export type StorePermission = "view" | "edit" | "deploy" | "rollback";

/** Keep the Store console's UI capability contract in one testable place. */
export function storePermissionsForRoles(
  roles: readonly string[],
): Record<StorePermission, boolean> {
  const has = (...allowed: string[]) => roles.some((role) => allowed.includes(role));
  const full = has("admin", "super_admin");
  const manager = has("store_manager");
  const moderator = has("moderator");

  return {
    view: full || manager || moderator,
    edit: full || manager,
    deploy: full,
    rollback: full,
  };
}
