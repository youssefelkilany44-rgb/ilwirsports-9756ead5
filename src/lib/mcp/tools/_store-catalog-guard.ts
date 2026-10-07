const PROTECTED_STORE_TABLES = new Set([
  "product_ai_drafts",
  "product_images",
  "product_packages",
  "product_variants",
  "products",
  "store_audit_log",
  "store_collections",
  "store_deployment",
  "store_homepage_sections",
  "store_versions",
]);

export function isProtectedStoreTable(table: string) {
  return PROTECTED_STORE_TABLES.has(table.toLowerCase());
}

export const STORE_CATALOG_GUARD_MESSAGE =
  "Direct generic writes are disabled for Store catalog and publication tables. Use the dedicated product draft, import, media, and confirmed publish tools so validation, preview, and audit safeguards run.";


/**
 * Spec 017 FR-017-24 — session / attendance / payment tables are also off
 * limits to the generic admin_insert / admin_update / admin_delete tools.
 * A raw sessions insert skipped create_session_with_host_participant, so the
 * host was never seated on the roster and no slug/QR/notification hooks ran
 * (live incident 2026-10-07, "Seri Riana Residence Futsal"). Every session
 * write must go through the host_* / join tools, which run the app's rules.
 */
const PROTECTED_SESSION_TABLES = new Set([
  "sessions",
  "session_participants",
  "session_checkins",
  "attendance_records",
  "participant_payments",
  "payment_audit_logs",
  "session_change_log",
  "flex_matches",
  "flex_match_results",
  "flex_players",
  "flex_standings",
]);

export function isProtectedSessionTable(table: string) {
  return PROTECTED_SESSION_TABLES.has(table.toLowerCase());
}

export const SESSION_GUARD_MESSAGE =
  "Sessions, rosters, attendance, payments and Flex results can't be written with generic admin tools. To create a session use host_create_session (it seats the host, checks the payment QR and returns the share link). To edit use host_edit_session / host_set_payment_qr; to join use join_session_with_confirmation.";
