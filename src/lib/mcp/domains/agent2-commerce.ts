// Structurally conforms to Agent 01's OmniDomainModule v1 (PR #187).
// Agent 05 integrates this module through composeOmniDomainModules; no edit to shared registry here.
import adjustInventory from "../tools/store-adjust-inventory";
import inventoryHistory from "../tools/store-get-inventory-history";

import previewTax from "../tools/store-preview-tax";

import inventoryLevels from "../tools/store-get-inventory-levels";
import lowStock from "../tools/store-list-low-stock";

export const agent2CommerceModule = {
  domain:"merchant",version:"1.0.0",
  tools:[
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
