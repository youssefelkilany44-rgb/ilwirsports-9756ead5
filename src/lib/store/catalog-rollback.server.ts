/** Spec037 A03: only the verified TanStack staff handler may call this helper.
 * Server-only service key RPC: never expose this service to browser code.
 * All actual state changes and the mandatory actor audit occur in ONE SQL txn.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CatalogRollbackReceipt {
  ok: true;
  inventory_preserved: true;
  variant_set_checked: true;
  active_version_id: string;
  restored: true;
}

export async function executeStaffCatalogRollback(input: {
  actorUserId: string;
  versionId: string;
}): Promise<CatalogRollbackReceipt> {
  if (!UUID.test(input.actorUserId) || !UUID.test(input.versionId)) {
    throw new Error("CATALOG_ROLLBACK_INVALID_ACTOR_OR_VERSION");
  }
  // PostgreSQL canonicalizes UUID output to lowercase. Normalize BEFORE
  // both the write and the receipt check or a valid uppercase UUID could
  // report failure after an already-committed catalog rollback.
  const versionId = input.versionId.toLowerCase();
  const actorUserId = input.actorUserId.toLowerCase();
  // Both actor and version are passed by a server function that has already
  // enforced authenticated JWT + rollback permission. The SQL bridge ALSO
  // requires service_role and a real admin/super_admin row.
  const { data, error } = await (supabaseAdmin as any).rpc(
    "rollback_store_version_as_staff",
    { _version_id: versionId, _actor_user_id: actorUserId },
  );
  if (error) throw new Error("CATALOG_ROLLBACK_FAILED: " + String(error.message || "DB call failed"));
  const receipt = data as Partial<CatalogRollbackReceipt> | null;
  if (!receipt || receipt.ok !== true || receipt.inventory_preserved !== true ||
    receipt.variant_set_checked !== true || receipt.restored !== true ||
    receipt.active_version_id !== versionId) {
    throw new Error("CATALOG_ROLLBACK_RECEIPT_INCOMPLETE");
  }
  return receipt as CatalogRollbackReceipt;
}
