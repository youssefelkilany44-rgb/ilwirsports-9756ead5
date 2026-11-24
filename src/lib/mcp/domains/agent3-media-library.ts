import backfillMediaReferenceTool from "../tools/store-media-reference-backfill";
import getMediaLineageTool from "../tools/store-get-media-lineage";
import inspectStoreShareTool from "../tools/store-share-diagnostics";
import listMediaJobsTool from "../tools/store-media-library-jobs";
import createMediaDerivativeTool from "../tools/store-media-create-derivative";
import importMediaArtworkTool from "../tools/store-media-import-artwork";
import listMediaLibraryTool from "../tools/store-media-library-list";
import createMediaUploadTool from "../tools/store-media-upload-create";
import mediaJobTool from "../tools/store-media-upload-job";
import editMediaLibraryTool from "../tools/store-media-library-edit";
import getMediaAssetTool from "../tools/store-media-library-get";
import getMediaUsageTool from "../tools/store-get-media-usage";

const base={domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",ownerLane:"agent3",version:"1.0.0"} as const;
export const mediaLibraryDomainModule={domain:"merchant",version:"1.0.0",tools:[
 {...base,tool:backfillMediaReferenceTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Bounded known-source reference index maintenance"},
 {...base,tool:getMediaLineageTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Read immutable source receipts"},
 {...base,tool:inspectStoreShareTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Verify public share"},
 {...base,tool:listMediaJobsTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"List actor-owned jobs"},
 {...base,tool:createMediaDerivativeTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Create immutable optimized artwork"},
 {...base,tool:importMediaArtworkTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Import licensed first-party artwork"},
 {...base,tool:getMediaAssetTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Verify asset by ID"},
 {...base,tool:getMediaUsageTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Inspect known references"},
 {...base,tool:listMediaLibraryTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Search verified assets"},
 {...base,tool:createMediaUploadTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Create private staged upload"},
 {...base,tool:mediaJobTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Recover, verify or cancel media jobs"},
 {...base,tool:editMediaLibraryTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Version-checked metadata and archive"}
]} as const;
