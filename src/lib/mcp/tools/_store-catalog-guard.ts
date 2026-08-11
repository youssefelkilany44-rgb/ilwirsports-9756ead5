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
