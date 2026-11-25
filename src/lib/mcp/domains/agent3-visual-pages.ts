import listVisualPagesTool from "../tools/store-list-pages";
import getVisualPageTool from "../tools/store-get-page";
import visualPageSchemaTool from "../tools/store-list-section-types";
import mutateVisualPageTool from "../tools/store-visual-page-mutate";
import visualPageReceiptTool from "../tools/store-get-visual-page-receipt";

const read=(tool:typeof listVisualPagesTool|typeof getVisualPageTool|typeof visualPageSchemaTool|typeof visualPageReceiptTool,description:string)=>({tool,domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent3",version:"1.0.0",description} as const);
export const visualPageDomainModule={domain:"merchant",version:"1.0.0",tools:[
 read(listVisualPagesTool,"List versioned pages"),read(getVisualPageTool,"Read draft and revisions"),read(visualPageSchemaTool,"Read authoring schema"),read(visualPageReceiptTool,"Reconcile receipt"),
 {tool:mutateVisualPageTool,domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",risk:"reversible_write",confirmation:"signed_one_use",idempotency:"operation_key",ownerLane:"agent3",version:"1.0.0",description:"Atomic versioned visual page mutation"},
]} as const;
