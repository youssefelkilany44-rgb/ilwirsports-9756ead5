import { workflowCommand, validateConfig } from "@/lib/omni-workflow-policy";
import { z } from "zod";
import { docVersion } from "./developer-reference.server";
import { checkSchemaPayload } from "./developer-guidance.server";
import { HomepageSectionSchema } from "@/lib/store/homepage-theme";
import { visualNodeSchema, visualDocumentSchema, validatePublishablePage } from "@/lib/store/visual-page";

export const validationOutput=z.object({
  version:z.string(), contract:z.string(),valid:z.boolean(),
  issues:z.array(z.object({code:z.string(),field:z.string().nullable()})).max(20),
  executed:z.literal(false),note:z.string(),
});
const pageLimits={maxChars:180000,maxNodes:16000,maxDepth:16};
const note="Validation only. Does not read or mutate a stored resource, check ownership, issue approval, schedule or publish. Resolve actual IDs and versions before an authorized preview.";
function invalid(code:string,field:string|null=null){return {valid:false,issues:[{code,field}]};}
function finish(contract:string,checked:{valid:boolean;issues:{code:string;field:string|null}[]},extra=""){
  return {version:docVersion,contract,...checked,executed:false as const,note:note+(extra?" "+extra:"")};
}
const nodeFields=["id","parentId","kind","visible","settings"];
const sectionFields=["id","kind","title","payload","sort","status","publish_at"];
const pageFields=["title","description","ogImage","settings","nodes"];
export function validateComponent(kind:"visual_node"|"homepage_section",raw:string){
  return finish(kind,checkSchemaPayload(raw,kind==="visual_node"?visualNodeSchema:HomepageSectionSchema,kind==="visual_node"?nodeFields:sectionFields,pageLimits),
    kind==="visual_node"?"A single node cannot prove parent linkage, sibling uniqueness or document accessibility; use validate_theme for the full document.":"Homepage section schema only; release readiness is separate.");
}
export function validateTheme(raw:string,requirePublishable:boolean){
  const schema=requirePublishable?visualDocumentSchema.superRefine((doc,ctx)=>{
    try{validatePublishablePage(doc);}catch{ctx.addIssue({code:"custom",path:["nodes"],message:"Document is not publishable."});}
  }):visualDocumentSchema;
  return finish(requirePublishable?"publishable_visual_document":"visual_document",checkSchemaPayload(raw,schema,pageFields,pageLimits),
    "Only the current typed visual-page document is supported. This is not a full storefront deployment check.");
}
export function validateThemeCodeblock(language:string,kind:"visual_node"|"homepage_section"|"visual_document",raw:string){
  if(language!=="json")return finish("theme_codeblock",invalid("unsupported_executable_code"),
    "ILWIR supports typed JSON settings, not arbitrary HTML, CSS, JavaScript, Liquid or executable code. No code was executed.");
  return kind==="visual_document"?validateTheme(raw,false):validateComponent(kind,raw);
}

export function validateWorkflow(raw:string){
  const schema=workflowCommand.superRefine((v,ctx)=>{
    if(v.op==="list"){ctx.addIssue({code:"custom",path:["op"],message:"Use the read-only workflow list tool."});return;}
    if((v.op==="create"||v.op==="edit")&&!validateConfig(v.body))ctx.addIssue({code:"custom",path:["body"],message:"Unsupported trigger/condition/action combination."});
  });
  return finish("workflow_command",checkSchemaPayload(raw,schema,["op","request_id","body"]),
    "Uses the actual workflow command and compatibility policy. A valid command does not prove a workflow exists, is active, or has run.");
}