import listMediaLibraryTool from "../tools/store-media-library-list";
import createMediaUploadTool from "../tools/store-media-upload-create";
import mediaJobTool from "../tools/store-media-upload-job";
import editMediaLibraryTool from "../tools/store-media-library-edit";
import getMediaAssetTool from "../tools/store-media-library-get";
import getMediaUsageTool from "../tools/store-get-media-usage";

const base={domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",ownerLane:"agent3",version:"1.0.0"} as const;
export const mediaLibraryDomainModule={domain:"merchant",version:"1.0.0",tools:[
 {...base,tool:getMediaAssetTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Verify asset by ID"},
 {...base,tool:getMediaUsageTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Inspect known references"},
 {...base,tool:listMediaLibraryTool,risk:"read",confirmation:"none",idempotency:"read_only",description:"Search verified assets"},
 {...base,tool:createMediaUploadTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Create private staged upload"},
 {...base,tool:mediaJobTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Recover, verify or cancel media jobs"},
 {...base,tool:editMediaLibraryTool,risk:"reversible_write",confirmation:"none",idempotency:"operation_key",description:"Version-checked metadata and archive"}
]} as const;
