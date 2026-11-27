/** OmniCommerce Domain 5 — role-scoped source tool discovery.
 * This is NOT a replacement for SDK tools/list or handler authorization.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { jsonResult, errorResult } from "./_admin";
import { resolveVerifiedPrincipal } from "../domains/principal.server";
import { getVisibleOmniTools, omniRegisteredSnapshot } from "../domains/registry";
import { OMNI_CONTRACT_VERSION } from "../domains/contracts";

export const pageSchema = z.object({
  schema_version:z.literal(OMNI_CONTRACT_VERSION),
  request_id:z.string().uuid(),
  source:z.literal("server_registered_handlers"),
  complete:z.boolean(),
  items:z.array(z.object({
    name:z.string(),title:z.string(),description:z.string(),
    domain:z.string(),access:z.string(),risk:z.string(),
    read_only:z.boolean(),idempotent:z.boolean(),
    source:z.literal("registered_handler"),
    audience:z.array(z.string()).optional(),
    confirmation:z.string().optional(),idempotency:z.string().optional(),
    authority:z.string().optional(),resource_scope:z.string().optional(),
  })),
  next_cursor:z.string().nullable(),
  note:z.string(),
});
async function fingerprint(value:unknown):Promise<string> {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
}
function offsetFromCursor(cursor:string|undefined,key:string,count:number):number|null {
  if(cursor===undefined)return 0;
  const match=/^omni-v1:([a-f0-9]{64}):([0-9]{1,5})$/.exec(cursor);
  if(!match||match[1]!==key)return null;
  const n=Number(match[2]);return Number.isSafeInteger(n)&&n>0&&n<count?n:null;
}
export const discoveryInput={
 domain:z.enum(["merchant","buyer","customer","developer","ai_operations"]).optional(),
 query:z.string().trim().max(80).optional(),
 cursor:z.string().max(96).optional(),
 limit:z.number().int().min(1).max(40).default(20),
};
export default defineTool({
  name:"omni_discover_capabilities",
  title:"Discover ILWIR registered MCP capabilities for your role",
  description:"Authenticated read-only. Enumerate source-registered MCP tools in stable pages with safe role-filtered guidance and required authorization class. First discover, then inspect a tool schema in your MCP client tools/list, and finally call its own protected handler. A listed tool is NOT proof its role check, remote client, provider or deployment works.",
  inputSchema:discoveryInput,
  outputSchema:{result:pageSchema},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:async(rawInput,ctx)=>{
    const parsedInput=z.object(discoveryInput).strict().safeParse(rawInput);
    if(!parsedInput.success)return errorResult("Use valid discovery filters.","invalid_input");
    const input=parsedInput.data;
    const authenticated=ctx.isAuthenticated();
    if(!authenticated)return errorResult("Sign in to discover merchant MCP capabilities.","unauthenticated");
    let principal:Awaited<ReturnType<typeof resolveVerifiedPrincipal>>={
      authenticated:false,staffRole:null,staffRoles:[],isHost:false,
    };
    if(authenticated){
      try{principal=await resolveVerifiedPrincipal(ctx,true);if(principal.authenticated!==true)throw new Error("unverified principal");}
      catch{return errorResult("Current role/host permissions could not be verified. Retry discovery.","backend_unavailable");}
    }
    const catalog=getVisibleOmniTools(omniRegisteredSnapshot(),principal);
    let items=catalog.filter(x=>input.domain===undefined || x.domain===input.domain);
    if(input.query){
      const q=input.query.toLowerCase();
      items=items.filter(x=>(x.name+" "+x.title+" "+x.description).toLowerCase().includes(q));
    }
    const key=await fingerprint([authenticated,[...principal.staffRoles].sort(),principal.isHost,input.domain??null,
      input.query?.trim().toLowerCase()??"",items]);
    const offset=offsetFromCursor(input.cursor,key,items.length);
    if(offset===null)return errorResult("Cursor expired or filters changed. Restart discovery from the first page.","invalid_input");
    const page=items.slice(offset,offset+input.limit);
    const payload={
      schema_version:OMNI_CONTRACT_VERSION,
      request_id:crypto.randomUUID(),
      source:"server_registered_handlers" as const,
      complete:offset+page.length>=items.length,
      items:page,
      next_cursor:offset+page.length<items.length ? "omni-v1:"+key+":"+(offset+page.length) : null,
      note:"Role-filtered guidance from source-registered handlers, not transport enforcement. Visibility never grants access to a specific resource or confirms deployment; each handler still enforces its own checks.",
    };
    const validated=pageSchema.safeParse(payload);
    if(!validated.success)return errorResult("The discovery result could not be validated.","backend_unavailable");
    return jsonResult(validated.data,"result");
  },
});
