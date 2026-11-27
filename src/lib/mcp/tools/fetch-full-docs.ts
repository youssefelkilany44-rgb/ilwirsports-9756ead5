import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, references, recovery, schemaFor, toolReference } from "../domains/developer-reference.server";
export default defineTool({
 name:"fetch_full_docs", title:"Fetch an authorized tool reference and schema",
 description:"Read-only exact tool documentation by tool:<registered_name> returned by search_docs_chunks. Includes SDK-generated input and declared output schema as JSON strings and current role-policy metadata. No arbitrary file, URL or database access.",
 inputSchema:{id:z.string().regex(/^tool:[a-z][a-z0-9_]{0,99}$/)},
 outputSchema:{result:z.object({version:z.string(),reference:toolReference,input_schema_json:z.string(),output_schema_json:z.string().nullable(),recovery:z.string(),verification:z.string()})},
 annotations:annotation,
 handler:({id},ctx)=>readDeveloper(ctx,p=>{
  const reference=references(p).find(x=>x.id===id);
  if(!reference)return null;
  const schema=schemaFor(id.slice(5),p);
  if(!schema)return null;
  return {version:docVersion,reference,...schema,recovery,verification:"Inspect the actual target handler receipt and reread its resource. A missing output schema means the contract remains unverified."};
 })
});