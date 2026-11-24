import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, readDeveloper, schemaFor } from "../domains/developer-reference.server";
import { toolNameSchema } from "../domains/developer-guidance.server";
export default defineTool({
 name:"introspect_store_schema",title:"Inspect a role-visible registered API schema",
 description:"Read-only contract introspection for an authorized registered tool. Returns exact SDK-generated input and declared output JSON Schema, not unrestricted SQL, database metadata, records or secrets.",
 inputSchema:{name:toolNameSchema},
 outputSchema:{result:z.object({version:z.string(),name:z.string(),input_schema_json:z.string(),output_schema_json:z.string().nullable(),note:z.string()})},
 annotations:annotation,
 handler:({name},ctx)=>readDeveloper(ctx,p=>{
  const schema=schemaFor(name,p);return schema?{version:docVersion,name,...schema,note:"Schema describes the tool API, not authorization to a record. Null output schema means no declared output contract."}:null;
 })
});