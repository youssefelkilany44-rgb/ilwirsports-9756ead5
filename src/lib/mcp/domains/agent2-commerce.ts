// Structurally conforms to Agent 01's OmniDomainModule v1 (PR #187).
// Agent 05 integrates this module through composeOmniDomainModules; no edit to shared registry here.
import adjustInventory from "../tools/store-adjust-inventory";
import inventoryHistory from "../tools/store-get-inventory-history";

import previewTax from "../tools/store-preview-tax";

import inventoryLevels from "../tools/store-get-inventory-levels";
import lowStock from "../tools/store-list-low-stock";

import paymentSettings from "../tools/store-get-payment-settings";
import paymentConfiguration from "../tools/store-manage-payment-configuration";
import paymentHistory from "../tools/store-get-payment-settings-history";

import orderTimeline from "../tools/store-get-order-timeline";

import productRails from "../tools/store-get-product-payment-rails";
import setProductRails from "../tools/admin-set-product-payment-rails";

import freeClaims from "../tools/store-get-free-claim-summary";

import bulkProductRails from "../tools/store-bulk-product-payment-rails";

import addOrderNote from "../tools/store-add-order-note";
import freeRewardRead from "../tools/admin-get-free-product-reward";
import freeRewardWrite from "../tools/admin-set-free-product-reward";

export const agent2CommerceModule = {
  domain:"merchant",version:"1.0.0",
  tools:[
    {tool:addOrderNote,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],enforcement:"handler",risk:"irreversible_write",confirmation:"signed_one_use",idempotency:"operation_key",ownerLane:"agent2",description:"Confirm append-only staff or customer-visible order note",workflow:"order.note"},
    {tool:freeRewardRead,domain:"merchant",version:"1.0.0",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent2",description:"Read reward policy and revision",workflow:"pricing.free-reward-read"},
    {tool:freeRewardWrite,domain:"merchant",version:"1.0.0",audience:["admin","super_admin"],enforcement:"handler",risk:"financial",confirmation:"signed_one_use",idempotency:"operation_key",ownerLane:"agent2",description:"Preview and confirm approved reward costs and policy",workflow:"pricing.free-reward-config"},
    {tool:setProductRails,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],enforcement:"handler",risk:"financial",confirmation:"signed_one_use",idempotency:"operation_key",ownerLane:"agent2",description:"Revision-bound product rail confirmation and durable receipt",workflow:"payment.product-rails"},
    {tool:bulkProductRails,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],enforcement:"handler",risk:"financial",confirmation:"signed_one_use",idempotency:"operation_key",ownerLane:"agent2",description:"Preview and confirm a bounded batch of existing product payment preferences",workflow:"payment.bulk-product-rails"},
    {tool:freeClaims,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent2",description:"Read committed free claims and recorded download attempts",workflow:"orders.free-claim-summary"},
    {tool:productRails,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent2",description:"Read product and effective payment preferences",workflow:"payment.product-rails"},
    {tool:orderTimeline,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Read independent order/payment/refund operational records",workflow:"order.timeline"},
    {tool:paymentSettings,domain:"merchant",version:"1.0.0",audience:["admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Read masked effective payment configuration and readiness",workflow:"payment.settings"},
    {tool:paymentConfiguration,domain:"merchant",version:"1.0.0",audience:["admin","super_admin"],
      enforcement:"handler",risk:"financial",confirmation:"signed_one_use",idempotency:"operation_key",
      ownerLane:"agent2",description:"Revision-bound payment settings confirmation",workflow:"payment.config"},
    {tool:paymentHistory,domain:"merchant",version:"1.0.0",audience:["admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Read sanitized payment settings audit receipts",workflow:"payment.history"},
    {tool:inventoryLevels,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Read real variant inventory and reservations",workflow:"inventory.availability"},
    {tool:lowStock,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Find low available stock on live finite variants",workflow:"inventory.low-stock"},
    {tool:previewTax,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Validate the active tax policy against an authoritative quote",workflow:"pricing.tax-preview"},
    {tool:adjustInventory,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],
      enforcement:"handler",risk:"financial",confirmation:"signed_one_use",idempotency:"operation_key",
      ownerLane:"agent2",description:"Audited compare-and-set physical inventory correction",workflow:"inventory.preview-confirm"},
    {tool:inventoryHistory,domain:"merchant",version:"1.0.0",audience:["store_manager","admin","super_admin"],
      enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",
      ownerLane:"agent2",description:"Bounded manual inventory adjustment receipt history",workflow:"inventory.history"},
  ],
} as const;