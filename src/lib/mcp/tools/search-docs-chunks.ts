import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { annotation, docVersion, domainSchema, readDeveloper, references, toolReference } from "../domains/developer-reference.server";
export default defineTool({
 name:"search_docs_chunks", title:"Search role-visible tool documentation",
 description:"Read-only searchable documentation derived from currently registered tool descriptions, exact policy metadata and input fields. Returns stable tool reference IDs for fetch_full_docs. Search does not execute tools or expose hidden tools.",
 inputSchema:{query:z.string().trim().min(1).max(120),domain:domainSchema.optional(),limit:z.number().int().min(1).max(30).default(10)},
 outputSchema:{result:z.object({version:z.string(),total:z.number().int(),items:z.array(toolReference),truncated:z.boolean()})},
 annotations:annotation,
 handler:({query,domain,limit},ctx)=>readDeveloper(ctx,p=>{
  const terms=query.toLowerCase().split(/\s+/);
  const matches=references(p).filter(r=>(!domain||r.domain===domain)&&terms.every(term=>[r.id,r.title,r.description,...r.input_fields].join(" ").toLowerCase().includes(term)));
  return {version:docVersion,total:matches.length,items:matches.slice(0,limit),truncated:matches.length>limit};
 })
});