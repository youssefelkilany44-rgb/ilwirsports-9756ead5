/**
 * Spec 037 / Agent 4: source-level merchant MCP discovery.
 *
 * Deliberately NOT an availability claim. Clients must call a tool from the
 * desired family with their own OAuth grants to establish real permission and
 * connectivity. This list contains representative registered tools, not SQL
 * access or a request to broaden roles.
 */
export const REMOTE_MERCHANT_FAMILIES = [
  { family: "catalog", sourceTools: ["admin_list_products", "store_create_product_draft", "store_update_product_draft", "store_publish_product_with_confirmation"], gap: "authorized full-product write and publication QA" },
  { family: "inventory", sourceTools: ["store_operations_health", "store_set_variants"], gap: "reconciled stock proposals, reservations and concurrent-write acceptance" },
  { family: "collections", sourceTools: ["store_collection_drafts"], gap: "source-only private collection creation; published version/rollback and remote acceptance unverified" },
  { family: "bundles_gifts", sourceTools: ["store_manage_marketing"], gap: "gift-with-purchase create/approval and quote/inventory acceptance" },
  { family: "imports", sourceTools: ["import_product_url_as_draft", "store_create_product_from_json", "store_get_import_status", "store_retry_import"], gap: "proven hosted jobs, licensed media and safe retries" },
  { family: "pricing_discounts", sourceTools: ["store_manage_kit_prices", "store_manage_promo_code"], gap: "approved quote parity and financial reconciliation" },
  { family: "orders_fulfilment", sourceTools: ["store_list_orders", "store_get_order", "store_update_order_status", "store_refund_order"], gap: "entitlement separation and scoped provider receipts" },
  { family: "customer_support", sourceTools: ["admin_get_user_profile_support_view", "admin_update_user_profile_support"], gap: "purpose-limited PII access and authorized write receipt" },
  { family: "marketing_email", sourceTools: ["admin_campaign_action", "admin_send_promo_campaign"], gap: "real provider receipts, unsubscribe and sending approvals" },
  { family: "store_brain", sourceTools: ["admin_get_store_analytics"], gap: "versioned recommendations and experiment decision ledger" },
  { family: "analytics_finance", sourceTools: ["admin_get_store_analytics", "store_sales_report"], gap: "atomic captured/live financial projection and provider proof" },
  { family: "marketplace_channels", sourceTools: ["admin_get_channel_feed_status", "feed_preview_diff"], gap: "marketplace XLSX/export and channel response receipts" },
  { family: "catalog_publishing_versions", sourceTools: ["store_publish_product_with_confirmation", "publish_product_page"], gap: "scoped rollback and concurrent publish QA" },
  { family: "payment_readiness", sourceTools: ["admin_payments_health", "admin_set_product_payment_rails"], gap: "sandbox webhook, owner settings approval, no secret exposure" },
  { family: "shipping_tax_settings", sourceTools: ["store_manage_shipping_policy"], gap: "versioned tax/settings authority and checkout quote parity" },
  { family: "operations_audit", sourceTools: ["store_operations_health", "admin_get_recent_store_errors", "list_product_audit_events"], gap: "hosted queue, durable retries/dead-letter and independent client acceptance" },
] as const;

export function merchantCapabilitySnapshot(visibleNames?:ReadonlySet<string>) {
  return REMOTE_MERCHANT_FAMILIES.flatMap(({ family, sourceTools, gap }) => {
    const tools=[...sourceTools].filter(name=>!visibleNames||visibleNames.has(name));
    if(!tools.length)return [];
    return [{family,source_tool_examples:tools,source_defined:true,
      remote_write_verified:false,pc_off_execution_verified:false,remaining_acceptance:gap}];
  });
}
