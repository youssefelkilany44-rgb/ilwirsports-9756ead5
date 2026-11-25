#!/usr/bin/env node
/** Exact source/manifest parity, not an authorization or live acceptance claim.
 * Uses TypeScript AST so comments, string literals and formatting cannot create phantom registrations.
 */
import ts from "typescript";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";

const root=resolve(import.meta.dirname,"..");
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function parse(path,source){return ts.createSourceFile(path,source,ts.ScriptTarget.Latest,true);}
function walk(node,fn){fn(node);ts.forEachChild(node,n=>walk(n,fn));}
function property(obj,key){return obj.properties.find(p=>ts.isPropertyAssignment(p)&&p.name.getText().replace(/^['"]|['"]$/g,"")===key)?.initializer;}
function literal(node){
  while(node&&(ts.isAsExpression(node)||ts.isParenthesizedExpression(node)))node=node.expression;
  return node&&ts.isStringLiteralLike(node)?node.text:null;
}
function duplicate(values){return [...new Set(values.filter((v,i)=>values.indexOf(v)!==i))];}

/** Parse the explicit policy table; no execution or inference from names. */
export function collectPolicies(source){
  const ast=parse("legacy-policies.ts",source), constants=new Map(), policies=new Map(), problems=[];
  function strings(node){
    while(node&&(ts.isAsExpression(node)||ts.isParenthesizedExpression(node)))node=node.expression;
    if(node&&ts.isIdentifier(node))return constants.get(node.text);
    if(!node||!ts.isArrayLiteralExpression(node))return undefined;
    const values=node.elements.map(literal);
    return values.every(v=>v!==null)?values:undefined;
  }
  walk(ast,node=>{
    if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)){
      const arr=strings(node.initializer);if(arr)constants.set(node.name.text,arr);
    }
    if(!ts.isCallExpression(node)||node.expression.getText()!=="add")return;
    const names=strings(node.arguments[0]), obj=node.arguments[1];
    if(!names||!obj||!ts.isObjectLiteralExpression(obj)){problems.push("unresolved policy entry");return;}
    const audience=strings(property(obj,"audience"));
    const fields=Object.fromEntries(["domain","access","authority","resource_scope"].map(k=>[k,literal(property(obj,k))]));
    if(!audience?.length||Object.values(fields).some(v=>!v)){problems.push("incomplete policy: "+names.join(","));return;}
    for(const name of names){
      if(policies.has(name))problems.push("duplicate policy: "+name);
      policies.set(name,{...fields,audience});
    }
  });
  return {policies,problems};
}
export function collectInventory({indexSource,readTool,files,manifest,policySource}){
  const {policies,problems}=collectPolicies(policySource);
  const index=parse("index.ts",indexSource), imported=new Map(), registered=[];
  for(const node of index.statements){
    if(!ts.isImportDeclaration(node)||!ts.isStringLiteral(node.moduleSpecifier))continue;
    const match=/^\.\/tools\/([\w-]+)$/.exec(node.moduleSpecifier.text);
    if(!match)continue;
    const id=node.importClause?.name?.text;
    if(!id||imported.has(id))problems.push("invalid/duplicate import: "+node.moduleSpecifier.text);
    else imported.set(id,match[1]+".ts");
  }
  let arrays=0;
  walk(index,node=>{
    if(!ts.isCallExpression(node)||node.expression.getText()!=="wrapTools")return;
    arrays++;
    const array=node.arguments[0];
    if(!array||!ts.isArrayLiteralExpression(array)){problems.push("registry must be statically enumerable");return;}
    for(const entry of array.elements){
      if(!ts.isIdentifier(entry)){problems.push("unsupported registration: "+entry.getText());continue;}
      registered.push(entry.text);
    }
  });
  if(arrays!==1)problems.push("expected one wrapTools registration array");
  if(duplicate(registered).length)problems.push("duplicate registrations: "+duplicate(registered));
  const registeredFiles=registered.map(id=>imported.get(id));
  for(const id of registered)if(!imported.has(id))problems.push("unlinked registration: "+id);
  for(const file of registeredFiles)if(file?.startsWith("_"))problems.push("helper registered: "+file);
  for(const file of files.filter(f=>f.endsWith(".ts")&&!f.startsWith("_")))if(!registeredFiles.includes(file))problems.push("orphan tool: "+file);
  if(duplicate(registeredFiles).length)problems.push("duplicate source modules");
  const tools=manifest?.mcp?.tools;
  if(!Array.isArray(tools))throw new Error("invalid manifest mcp.tools");
  const names=tools.map(t=>t.name);
  if(duplicate(names).length)problems.push("duplicate manifest names: "+duplicate(names));
  const byName=new Map(tools.map(t=>[t.name,t]));
  const rows=[];
  for(const file of registeredFiles.filter(Boolean)){
    const source=readTool(file), ast=parse(file,source), definitions=[], constants=new Map();
    walk(ast,node=>{
      if(ts.isVariableDeclaration(node)&&ts.isIdentifier(node.name)&&literal(node.initializer)!==null)
        constants.set(node.name.text,literal(node.initializer));
      if(ts.isCallExpression(node)&&node.expression.getText()==="defineTool"&&node.arguments[0]&&ts.isObjectLiteralExpression(node.arguments[0]))
        definitions.push(node.arguments[0]);
    });
    if(definitions.length!==1){problems.push("cannot link unique defineTool: "+file);continue;}
    const def=definitions[0], nameNode=property(def,"name");
    const name=literal(nameNode)??constants.get(nameNode?.getText());
    if(!name){problems.push("unresolved tool name: "+file);continue;}
    const item=byName.get(name);
    if(!item)problems.push("missing manifest tool: "+name);
    const handler=property(def,"handler");
    if(!handler)problems.push("missing handler: "+name);
    const calls=[];
    if(handler)walk(handler,node=>{
      if(ts.isCallExpression(node)){
        const target=node.expression.getText();
        if(/^(requireAdmin|requireStaff|requireHost|requireUser|requireAuth|requireAuthenticated|requireOwner|requireSuperAdmin)$/.test(target)||/^ctx\.(isAuthenticated|getUserId|getClientId|getClaims)$/.test(target))
          calls.push({expression:target,arguments:node.arguments.map(a=>a.getText()).join(", "),line:ast.getLineAndCharacterOfPosition(node.getStart()).line+1});
      }
    });
    if(!item?.inputSchema||item.inputSchema.type!=="object")problems.push("missing object input schema: "+name);
    if(typeof item?.description!=="string"||!item.description.trim())problems.push("missing manifest description: "+name);
    const policy=policies.get(name);
    if(!policy)problems.push("missing explicit audience policy: "+name);
    rows.push({name,file,handler_line:handler?ast.getLineAndCharacterOfPosition(handler.getStart()).line+1:null,
      source_sha256:hash(source),input_schema_sha256:item?.inputSchema?hash(item.inputSchema):null,
      output_schema_sha256:item?.outputSchema?hash(item.outputSchema):null,
      policy:policy??null,annotations:item?.annotations??{},guard_evidence:calls,
      risk:item?.annotations?.readOnlyHint===true?"read":"operation_specific_review_required",
      confirmation_contract:"handler_specific_review_required",
      idempotency_contract:"handler_specific_review_required",
      schema_status:item?.outputSchema?"declared_output":"output_schema_missing",
      permission_review:"explicit_audience_mapped_handler_review_incomplete",
      live_acceptance:"not_verified"});
  }
  if(duplicate(rows.map(x=>x.name)).length)problems.push("duplicate source tool names");
  for(const name of names)if(!rows.some(x=>x.name===name))problems.push("orphan manifest tool: "+name);
  for(const name of policies.keys())if(!rows.some(x=>x.name===name))problems.push("orphan policy: "+name);
  return {version:2,source:"registered_handler_ast_explicit_policies_and_committed_manifest",tools:rows,problems};
}
export function currentInventory(base=root){
  const toolsDir=join(base,"src/lib/mcp/tools");
  return collectInventory({indexSource:readFileSync(join(base,"src/lib/mcp/index.ts"),"utf8"),
    files:readdirSync(toolsDir),readTool:file=>readFileSync(join(toolsDir,file),"utf8"),
    manifest:JSON.parse(readFileSync(join(base,".lovable/mcp/manifest.json"),"utf8")),
    policySource:readFileSync(join(base,"src/lib/mcp/domains/legacy-policies.ts"),"utf8")});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const inventory=currentInventory();
  if(inventory.problems.length){console.error(inventory.problems.join("\n"));process.exitCode=1;}
  else {
    const target=join(root,"docs/omnicommerce/tool-evidence.v1.json");
    const content=JSON.stringify(inventory,null,2)+"\n";
    if(process.argv.includes("--write"))writeFileSync(target,content);
    else if(process.argv.includes("--check")&&readFileSync(target,"utf8").replace(/\r\n/g,"\n")!==content){console.error("MCP evidence drift; regenerate after SDK extraction");process.exitCode=1;}
    console.log(JSON.stringify({registered:inventory.tools.length,outputSchemas:inventory.tools.filter(t=>t.output_schema_sha256).length,guardEvidence:inventory.tools.filter(t=>t.guard_evidence.length).length,problems:inventory.problems.length}));
  }
}
