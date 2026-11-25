// Authoritative master parsing shared by the generator and read-only guard.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
export const MASTER_SHA256="0b45f31dde168f81e89e72d1ecde89dc6b8a23fc013a3b576535634726e6b10d";
export function deriveMasterRequirements(source){
 const master=source.replace(/\r\n/g,"\n");
 assert.equal(createHash("sha256").update(master).digest("hex"),MASTER_SHA256,"owner master changed; append an explicit supplemental specification rather than silently rewriting it");
 const rows=[];
 let section=0, domain=0;
 // Domain 20 is cross-lane. Keep original owner assignments stable.
 const owner=(name)=>{
  if(domain===20){
   if(name&&/^(store_(list_integrations|get_integration_status|validate_integration))$/.test(name))return 1;
   if(name&&/^(store_manage_metafield_definitions|store_manage_metafields|store_manage_metaobjects)$/.test(name))return 3;
   if(name&&/webhook|extension|background_jobs/.test(name))return 4;
   return 5;
  }
  return domain?(domain<=4||(domain>=8&&domain<=14)?2:domain<=7?3:4):[4,5,7,8].includes(section)?1:5;
 };
 const reference=()=>domain===10?"https://shopify.dev/docs/agents/ucp":domain===6?"https://shopify.dev/docs/storefronts/themes":domain===14?"https://shopify.dev/docs/apps/build/customer-accounts-mcp":domain?"https://shopify.dev/docs/api/admin-graphql":null;
 const row=(id,lineNo,text,name=null)=>({requirement_id:id,master_spec_section:domain?`6/Domain ${domain} line ${lineNo}`:`${section} line ${lineNo}`,requirement_text:text,shopify_reference:reference(),assigned_agent:owner(name),tool_name:name});
 master.split("\n").forEach((raw,index)=>{
  const line=raw.trim(),lineNo=index+1;
  const heading=line.match(/^### (\d+)\./);
  if(heading){section=Number(heading[1]);domain=0;return;}
  const domainHeading=line.match(/^#### Domain (\d+)/);
  if(domainHeading){domain=Number(domainHeading[1]);return;}
  if(!section||!line||/^#|^\*\*|^END OF|^---$/.test(line))return;
  if((domain&&/^(store_|search_catalog|lookup_catalog|get_my_)/.test(line))||(section===5&&line.startsWith("learn_ilwir_api"))){
   for(const name of line.match(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/g)??[]){
    const prefix=domain?"D"+String(domain).padStart(2,"0"):"DEV";
    rows.push(row(prefix+"-"+name,lineNo,line,name));
   }
  }else rows.push(row("L"+String(lineNo).padStart(3,"0"),lineNo,line));
 });
 assert.equal(rows.length,760,"exact master row count");
 assert.equal(new Set(rows.map(r=>r.requirement_id)).size,760,"unique master IDs");
 assert.equal(rows.filter(r=>r.tool_name).length,484,"master named obligations");
 assert.equal(new Set(rows.filter(r=>r.tool_name&&r.master_spec_section.startsWith("6/Domain")).map(r=>r.master_spec_section.split(" line ")[0])).size,20);
 return rows;
}
