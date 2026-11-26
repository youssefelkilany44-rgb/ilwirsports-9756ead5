const PROTECTED_STORE_TABLES = new Set([
  "product_ai_drafts",
  "product_images",
  "product_packages",
  "product_variants",
  "products",
  "store_audit_log",
  "store_stock_locations",
  "store_stock_location_operations",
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

/**
 * 022 Phase C C1 — generic admin_insert / admin_update / admin_delete are
 * deny-by-default. Only tables listed here accept generic writes; everything
 * else (including any table added later) needs a dedicated, audited tool.
 * Keep this list short: add a table only after reviewing that a raw write
 * cannot bypass a publish gate, a payment, a role, or a privacy rule.
 */
const GENERIC_WRITABLE_TABLES = new Set([
  "venues", // venue metadata (name, address, map fields)
  "store_product_input_drafts", // catalog drafts only; publish stays on store_publish_product_with_confirmation
]);

/** Never writable through the generic tools, whatever the allowlist says. */
const GENERIC_WRITE_FORBIDDEN_TABLES = new Set([
  "user_roles",
  "admin_audit_log",
  "mcp_tool_calls",
  "auth_event_log",
  "attendance_audit_log",
  "store_audit_log",
  "store_stock_locations",
  "store_stock_location_operations",
  "payment_audit_logs",
  "account_classifications",
  "user_suspensions",
  "organizer_payouts",
  "payments",
  "orders",
  "refund_requests",
  "memberships",
  "club_memberships",
  "membership_tiers",
  "club_membership_plans",
  "participant_payments",
  "app_secrets",
  "profiles_private",
  "signed_action_consumptions",
]);

/** Name patterns that are never writable generically (memberships, HitPay, sessions, flex, audit/log). */
const GENERIC_WRITE_FORBIDDEN_PATTERN =
  /^(membership_|memberships$|hitpay_|sessions?$|session_|attendance_|flex_|payment_|participant_payments$|order_|user_roles$)|_(audit|log)$/;

export function isGenericWritableTable(table: string) {
  const t = table.toLowerCase();
  if (GENERIC_WRITE_FORBIDDEN_TABLES.has(t)) return false;
  if (GENERIC_WRITE_FORBIDDEN_PATTERN.test(t)) return false;
  if (PROTECTED_SESSION_TABLES.has(t) || PROTECTED_STORE_TABLES.has(t)) return false;
  return GENERIC_WRITABLE_TABLES.has(t);
}

export const GENERIC_WRITE_REFUSED_MESSAGE =
  "This table is not writable through the generic admin tools. Use the dedicated admin or staff tool for it (see the tool list), which applies its own validation, reason and audit rules.";
