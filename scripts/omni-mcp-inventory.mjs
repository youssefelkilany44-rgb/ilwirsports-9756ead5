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

const TOOL_REFERENCE=Symbol("imported default tool identity"), PURE_HELPER=Symbol("local object helper");
const allowed={
  domain:new Set(["merchant","buyer","customer","developer","ai_operations"]),
  audience:new Set(["anonymous","customer","host","store_manager","moderator","admin","super_admin","tournament_manager"]),
  enforcement:new Set(["handler","authenticated_user_scope"]),
  risk:new Set(["read","draft","reversible_write","irreversible_write","financial","unknown"]),
  confirmation:new Set(["none","preview_confirm","signed_one_use","external_handoff"]),
  idempotency:new Set(["read_only","operation_key","single_use_token","provider_ref"]),
  ownerLane:new Set(["agent1","agent2","agent3","agent4","agent5"]),
};
function unwrap(node){
  while(node&&(ts.isAsExpression(node)||ts.isParenthesizedExpression(node)||ts.isSatisfiesExpression(node)||ts.isTypeAssertionExpression(node)))node=node.expression;
  return node;
}
function dataObject(value){return !!value&&typeof value==="object"&&!Array.isArray(value)&&!value[TOOL_REFERENCE]&&!value[PURE_HELPER];}

/** Interpret only the declarative forms used by the owner modules. Never import
 * or execute a module, service, helper, getter or arbitrary JavaScript expression.
 * The opaque tool token cannot be manufactured by a same-name object literal.
 */
function domainSource(source,file){
  const ast=parse(file,source), bindings=new Map(), imported=new Map(), exported=new Set();
  const fail=message=>{throw new Error(`${file}: ${message}`);};
  if(ast.parseDiagnostics.length)fail("invalid domain source");
  for(const statement of ast.statements){
    if(ts.isImportDeclaration(statement)){
      const clause=statement.importClause;
      if(clause?.isTypeOnly)continue;
      if(clause?.namedBindings&&ts.isNamedImports(clause.namedBindings)&&!clause.name&&clause.namedBindings.elements.every(e=>e.isTypeOnly))continue;
      const match=ts.isStringLiteral(statement.moduleSpecifier)&&/^\.\.\/tools\/([\w-]+)$/.exec(statement.moduleSpecifier.text);
      if(!match||!clause?.name||clause.namedBindings)fail("unsupported domain import");
      const id=clause.name.text;
      if(imported.has(id)||bindings.has(id))fail("duplicate domain binding: "+id);
      imported.set(id,{[TOOL_REFERENCE]:match[1]+".ts"});continue;
    }
    if(ts.isEmptyStatement(statement))continue;
    if(!ts.isVariableStatement(statement)||!(statement.declarationList.flags&ts.NodeFlags.Const))
      fail("unsupported domain execution or mutable declaration");
    for(const declaration of statement.declarationList.declarations){
      if(!ts.isIdentifier(declaration.name)||!declaration.initializer)fail("unresolved domain declaration");
      const name=declaration.name.text;
      if(imported.has(name)||bindings.has(name))fail("duplicate domain binding: "+name);
      bindings.set(name,declaration.initializer);
      if(statement.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))exported.add(name);
    }
  }
  let steps=0;
  function value(raw,env=new Map(),trail=new Set()){
    if(++steps>20000)fail("domain expression limit exceeded");
    const node=unwrap(raw);
    if(!node)fail("missing domain expression");
    if(ts.isStringLiteralLike(node))return node.text;
    if(node.kind===ts.SyntaxKind.TrueKeyword)return true;
    if(node.kind===ts.SyntaxKind.FalseKeyword)return false;
    if(node.kind===ts.SyntaxKind.NullKeyword)return null;
    if(ts.isNumericLiteral(node))return Number(node.text);
    if(ts.isIdentifier(node)){
      const name=node.text;
      if(env.has(name))return env.get(name);
      if(imported.has(name))return imported.get(name);
      if(!bindings.has(name)||trail.has(name))fail("unresolved or cyclic domain binding: "+name);
      // Top-level const bindings do not capture a caller helper's parameters.
      return value(bindings.get(name),new Map(),new Set([...trail,name]));
    }
    if(ts.isArrayLiteralExpression(node)){
      return node.elements.flatMap(element=>{
        if(!ts.isSpreadElement(element))return [value(element,env,trail)];
        const part=value(element.expression,env,trail);
        if(!Array.isArray(part))fail("unresolved domain array spread");
        return part;
      });
    }
    if(ts.isObjectLiteralExpression(node)){
      const result=Object.create(null);
      for(const field of node.properties){
        if(ts.isSpreadAssignment(field)){
          const part=value(field.expression,env,trail);
          if(!dataObject(part))fail("unresolved domain object spread");
          Object.assign(result,part);continue;
        }
        if(!ts.isPropertyAssignment(field)&&!ts.isShorthandPropertyAssignment(field))fail("unsupported domain property");
        const key=ts.isIdentifier(field.name)||ts.isStringLiteral(field.name)?field.name.text:null;
        if(!key||["__proto__","constructor","prototype"].includes(key))fail("unsupported domain property name");
        if(ts.isShorthandPropertyAssignment(field)&&field.objectAssignmentInitializer)fail("unsupported domain shorthand default");
        result[key]=value(ts.isPropertyAssignment(field)?field.initializer:field.name,env,trail);
      }
      return result;
    }
    if(ts.isArrowFunction(node)){
      if(node.modifiers?.length||!ts.isObjectLiteralExpression(unwrap(node.body))||node.parameters.some(p=>!ts.isIdentifier(p.name)||p.dotDotDotToken||p.initializer||p.questionToken))
        fail("unsupported domain helper");
      if(duplicate(node.parameters.map(p=>p.name.text)).length)fail("duplicate domain helper parameter");
      return {[PURE_HELPER]:node};
    }
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)){
      const name=node.expression.text;
      if(!bindings.has(name)||env.has(name)||trail.has("call:"+name))fail("unsupported or recursive domain call");
      const helper=value(node.expression,env,trail)?.[PURE_HELPER];
      if(!helper||node.arguments.length!==helper.parameters.length)fail("unresolved domain helper or arity");
      const args=node.arguments.map(argument=>value(argument,env,trail));
      const parameters=new Map(helper.parameters.map((parameter,i)=>[parameter.name.text,args[i]]));
      return value(helper.body,parameters,new Set([...trail,"call:"+name]));
    }
    fail("unsupported domain expression: "+ts.SyntaxKind[node.kind]);
  }
  // A const initializer may still execute code even if its result is unused.
  for(const [name,node] of bindings)value(node,new Map(),new Set([name]));
  return name=>{
    if(!exported.has(name))fail("missing named module export: "+name);
    return value(bindings.get(name),new Map(),new Set([name]));
  };
}

/** Match registry.ts: composed registrations override legacy policy by the
 * exact imported tool object. Only the canonical top-level composition counts.
 */
function collectComposedPolicies(index,readDomain,registeredFiles,wrapPosition){
  const registrations=new Map(), problems=[], imports=new Map(), composers=new Set(), calls=[];
  for(const statement of index.statements){
    if(!ts.isImportDeclaration(statement)||!ts.isStringLiteral(statement.moduleSpecifier))continue;
    const clause=statement.importClause, named=clause?.namedBindings;
    if(statement.moduleSpecifier.text==="./domains/registry"&&!clause?.isTypeOnly&&(clause?.name||!named||!ts.isNamedImports(named)))
      problems.push("unsupported domain registry import");
    if(clause?.isTypeOnly||!named||!ts.isNamedImports(named))continue;
    const path=statement.moduleSpecifier.text;
    for(const element of named.elements){
      if(element.isTypeOnly)continue;
      const local=element.name.text, exported=element.propertyName?.text??local;
      if(exported==="composeOmniDomainModules"&&path!=="./domains/registry")
        problems.push("unsupported domain composer import: "+path);
      if(path==="./domains/registry"&&exported==="composeOmniDomainModules")composers.add(local);
      else {
        const match=/^\.\/domains\/([\w-]+)$/.exec(path);
        if(match){
          if(imports.has(local))problems.push("duplicate domain import binding: "+local);
          imports.set(local,{file:match[1]+".ts",exported});
        }
      }
    }
  }
  walk(index,node=>{
    if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&
      (composers.has(node.expression.text)||node.expression.text==="composeOmniDomainModules"))calls.push(node);
    if((ts.isPropertyAccessExpression(node)&&node.name.text==="composeOmniDomainModules")||
      (ts.isElementAccessExpression(node)&&literal(node.argumentExpression)==="composeOmniDomainModules")||
      (ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword))
      problems.push("unsupported indirect domain composition access");
  });
  const compositionEntries=new Set(calls.flatMap(call=>{
    const entries=unwrap(call.arguments[0]);return entries&&ts.isArrayLiteralExpression(entries)?[...entries.elements]:[];
  }));
  const usedModules=new Set([...compositionEntries].filter(ts.isIdentifier).map(entry=>entry.text));
  walk(index,node=>{
    if(!ts.isIdentifier(node)||ts.isImportSpecifier(node.parent))return;
    if(usedModules.has(node.text)&&imports.has(node.text)&&!compositionEntries.has(node))
      problems.push("domain module reference outside composition: "+node.text);
    if(composers.has(node.text)&&!(ts.isCallExpression(node.parent)&&node.parent.expression===node))
      problems.push("unsupported domain composer reference: "+node.text);
  });
  if(calls.length>1)problems.push("duplicate domain composition calls");
  const seenModules=new Set(), readers=new Map();
  for(const call of calls){
    if(!composers.has(call.expression.text)||!ts.isExpressionStatement(call.parent)||call.parent.parent!==index||call.getStart()>=wrapPosition){
      problems.push("unlinked, conditional or late domain composition");continue;
    }
    const entries=unwrap(call.arguments[0]);
    if(call.arguments.length!==1||!entries||!ts.isArrayLiteralExpression(entries)){
      problems.push("domain composition must be statically enumerable");continue;
    }
    for(const entry of entries.elements){
      if(!ts.isIdentifier(entry)||!imports.has(entry.text)){
        problems.push("unresolved named domain import: "+entry.getText());continue;
      }
      const {file,exported}=imports.get(entry.text), identity=file+":"+exported;
      if(seenModules.has(identity)){problems.push("duplicate composed module: "+identity);continue;}
      seenModules.add(identity);
      try{
        if(typeof readDomain!=="function")throw new Error("domain source reader required");
        if(!readers.has(file))readers.set(file,domainSource(readDomain(file),file));
        const module=readers.get(file)(exported);
        if(!dataObject(module)||!allowed.domain.has(module.domain)||typeof module.version!=="string"||!module.version.trim()||!Array.isArray(module.tools))throw new Error("incomplete domain module: "+identity);
        for(const registration of module.tools){
          if(!dataObject(registration)||registration.domain!==module.domain)throw new Error("domain registration mismatch: "+identity);
          const toolFile=registration.tool?.[TOOL_REFERENCE];
          if(!toolFile||!registeredFiles.includes(toolFile))throw new Error("unregistered domain tool identity: "+(toolFile??identity));
          if(registrations.has(toolFile))throw new Error("duplicate domain tool identity: "+toolFile);
          if(!Array.isArray(registration.audience)||!registration.audience.length||registration.audience.some(a=>!allowed.audience.has(a))||duplicate(registration.audience).length||
            ["enforcement","risk","confirmation","idempotency","ownerLane"].some(key=>!allowed[key].has(registration[key]))||
            ["version","description"].some(key=>typeof registration[key]!=="string"||!registration[key].trim()))throw new Error("incomplete explicit domain contract: "+toolFile);
          if((registration.risk==="financial"||registration.risk==="irreversible_write")&&registration.confirmation==="none")throw new Error("high-risk domain tool lacks confirmation: "+toolFile);
          if(registration.audience.includes("anonymous")&&registration.risk!=="read")throw new Error("anonymous domain tool is not read-only: "+toolFile);
          registrations.set(toolFile,registration);
        }
      }catch(error){problems.push("domain policy unresolved: "+(error instanceof Error?error.message:String(error)));}
    }
  }
  return {registrations,problems};
}

function explicitPolicy(registration){
  const audience=registration.audience;
  return {domain:registration.domain,
    access:audience.includes("anonymous")?"public":audience.includes("customer")?"customer":audience.includes("host")?"host":"staff",
    authority:registration.enforcement,resource_scope:registration.enforcement,audience};
}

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
export function collectInventory({indexSource,readTool,readDomain,files,manifest,policySource}){
  const {policies,problems}=collectPolicies(policySource);
  const index=parse("index.ts",indexSource), imported=new Map(), registered=[];
  if(index.parseDiagnostics.length)problems.push("invalid registry source");
  for(const node of index.statements){
    if(!ts.isImportDeclaration(node)||!ts.isStringLiteral(node.moduleSpecifier))continue;
    const match=/^\.\/tools\/([\w-]+)$/.exec(node.moduleSpecifier.text);
    if(!match)continue;
    const id=node.importClause?.name?.text;
    if(!id||imported.has(id))problems.push("invalid/duplicate import: "+node.moduleSpecifier.text);
    else imported.set(id,match[1]+".ts");
  }
  let arrays=0, wrapPosition=Infinity;
  walk(index,node=>{
    if(!ts.isCallExpression(node)||node.expression.getText()!=="wrapTools")return;
    arrays++;
    wrapPosition=Math.min(wrapPosition,node.getStart());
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
  const composed=collectComposedPolicies(index,readDomain,registeredFiles,wrapPosition);
  problems.push(...composed.problems);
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
    const registration=composed.registrations.get(file);
    const policy=registration?explicitPolicy(registration):policies.get(name);
    if(registration&&(registration.risk==="read")!==(item?.annotations?.readOnlyHint===true))
      problems.push("domain read-only annotation mismatch: "+name);
    if(!policy)problems.push("missing explicit audience policy: "+name);
    rows.push({name,file,handler_line:handler?ast.getLineAndCharacterOfPosition(handler.getStart()).line+1:null,
      // Git checkout line endings are transport formatting, not source changes.
      source_sha256:hash(source.replace(/\r\n/g,"\n")),input_schema_sha256:item?.inputSchema?hash(item.inputSchema):null,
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
    readDomain:file=>readFileSync(join(base,"src/lib/mcp/domains",file),"utf8"),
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
