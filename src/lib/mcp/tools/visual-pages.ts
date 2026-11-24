import {defineTool} from "@lovable.dev/mcp-js";
import {z} from "zod";
import {requireAdmin,guardError,jsonResult,errorResult} from "./_admin";
import {pageIdSchema,pageListSchema,pageMutationSchema} from "@/lib/store/visual-page-input";
import {sectionKinds,blockKinds,visualNodeSchema,visualDocumentSchema} from "@/lib/store/visual-page";

function refusal(e:unknown){
 const message=e instanceof Error?e.message:"";
 const safe=/^(visual_[a-z_]+|confirm_token_[a-z_]+)$/.test(message)?message:"visual_operation_failed";
 return errorResult("Page operation refused. Check inputs, current version and receipt; preview again if stale.",safe);
}
export const listVisualPagesTool=defineTool({
 name:"store_list_pages",title:"List visual pages",
 description:"Admin-only paginated listing of visual pages, templates and their revision/publication pointers. Does not include unpublished content.",
 inputSchema:pageListSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(input,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await (await import("@/lib/store/visual-page.server")).listVisualPages(g.userId,pageListSchema.parse(input)),"pages");}catch(e){return refusal(e);}
 },
});
export const getVisualPageTool=defineTool({
 name:"store_get_page",title:"Read visual page draft and revision history",
 description:"Admin-only exact working-copy document, typed section/block IDs, version, release pointers and latest 100 revision records. Use before editing.",
 inputSchema:pageIdSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await (await import("@/lib/store/visual-page.server")).getVisualPage(g.userId,id),"page");}catch(e){return refusal(e);}
 },
});
export const visualPageSchemaTool=defineTool({
 name:"store_list_section_types",title:"Visual page authoring schema",
 description:"Admin-only authoring settings and allowed section/block types; no arbitrary code. Use stable UUIDs and parentId for nested blocks.",
 inputSchema:{},annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async(_,ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
 return jsonResult({sectionKinds,blockKinds,defaultNode:visualNodeSchema.parse({id:"00000000-0000-4000-8000-000000000001",parentId:null,kind:"rich_text",settings:{}}),documentExample:visualDocumentSchema.parse({title:"Example"}),limits:{sections:25,nodes:100,nestedDepth:3},ordering:"Sibling order is document array order."},"authoring_schema");
 },
});
export const mutateVisualPageTool=defineTool({
 name:"store_visual_page_mutate",title:"Preview or confirm visual page change",
 description:"Admin only. Real versioned pages: create, save (including section/block ordering), restore draft, publish, schedule, unpublish, rollback, archive and unarchive. For duplication/template reuse create a new page with source document. First call without token; confirm with exact returned request/token. Public pages use /pages/{slug}; templates and QA drafts never publish. The reserved landing slug ilwir-store-navigation uses navigation sections with navigationPlacement=header/footer, labelled button links, and optional labelled groups. Its release changes the store menu, not a public landing URL.",
 inputSchema:{request:pageMutationSchema,token:z.string().max(512).optional()},
 annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false},
 handler:async({request,token},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{const service=await import("@/lib/store/visual-page.server");
  return jsonResult(token?await service.confirmPageMutation(g.userId,request,token):await service.previewPageMutation(g.userId,request),token?"receipt":"preview");}catch(e){return refusal(e);}
 },
});
export const visualPageReceiptTool=defineTool({
 name:"store_get_visual_page_receipt",title:"Recover visual page mutation receipt",
 description:"Admin-only receipt lookup by the requestId previously used by this actor. If confirm timed out, check this before retrying.",
 inputSchema:pageIdSchema.shape,annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 handler:async({id},ctx)=>{const g=await requireAdmin(ctx);if(!g.ok)return guardError(g);
  try{return jsonResult(await (await import("@/lib/store/visual-page.server")).getVisualPageReceipt(g.userId,id),"receipt");}catch(e){return refusal(e);}
 },
});
// Agent01 owns the central registry. This module is an integration-ready export,
// not a claim of runtime registration.
const read=(tool:typeof listVisualPagesTool|typeof getVisualPageTool|typeof visualPageSchemaTool|typeof visualPageReceiptTool,description:string)=>({tool,domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",risk:"read",confirmation:"none",idempotency:"read_only",ownerLane:"agent3",version:"1.0.0",description} as const);
export const visualPageDomainModule={domain:"merchant",version:"1.0.0",tools:[
 read(listVisualPagesTool,"List versioned pages"),read(getVisualPageTool,"Read draft and revisions"),read(visualPageSchemaTool,"Read authoring schema"),read(visualPageReceiptTool,"Reconcile receipt"),
 {tool:mutateVisualPageTool,domain:"merchant",audience:["admin","super_admin"],enforcement:"handler",risk:"reversible_write",confirmation:"signed_one_use",idempotency:"operation_key",ownerLane:"agent3",version:"1.0.0",description:"Atomic versioned visual page mutation"},
]} as const;
