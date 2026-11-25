const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root='D:/app/ilwir-omnicommerce-agent04-observation-truth-r10';
const base='0d5aa369ac6d15e5bafba8e19860ccc7e4846f90';
const out=path.join(root,'specs/omnicommerce-agent04-growth/evidence/r10-observation-truth');
const full=['src/lib/automation-jobs.ts','src/routes/admin.store.automation.tsx','src/test/automation-jobs.test.ts','src/test/automation-jobs-age.test.ts','src/test/omnicommerce-webhook-observation-truth.test.ts','src/test/omnicommerce-webhook-observation-reader.test.ts','src/test/omnicommerce-webhook-observation-ui.test.tsx'];
const file='src/lib/store-admin.functions.ts';
async function formattedFiles(write) {
 const prettier=require(path.join(root,'node_modules/prettier'));
 for(const p of full){
  const fp=path.join(root,p),before=fs.readFileSync(fp,'utf8');
  const after=await prettier.format(before,{...await prettier.resolveConfig(fp),filepath:fp});
  if(write)fs.writeFileSync(fp,after);else if(before!==after)throw Error('Formatting differs: '+p);
 }
 const fp=path.join(root,file);let text=fs.readFileSync(fp,'utf8');
 for(const [from,to,indent] of [
  ['    // 3 + 8. Mixed webhook observations;','    // 4. Payment ledger',4],
  ['export const getAutomationJobs =','// ============ ORDER TRANSITIONS',0],
 ]){
  const start=text.indexOf(from),end=text.indexOf(to,start);
  if(start<0||end<=start)throw Error('Owned region missing');
  const content=text.slice(start,end).trimEnd().split('\n').map(line=>indent?line.slice(Math.min(indent,line.search(/\S|$/))):line).join('\n');
  const config=await prettier.resolveConfig(fp);
  const next=await prettier.format(content,{...config,printWidth:(config?.printWidth??80)-indent,filepath:fp});
  const indented=next.trimEnd().split('\n').map(line=>line?' '.repeat(indent)+line:'').join('\n')+'\n\n';
  const result=text.slice(0,start)+indented+text.slice(end);
  if(!write&&text!==result)throw Error('Formatting differs in owned region: '+from);
  text=result;
 }
 if(write)fs.writeFileSync(fp,text);
 console.log(JSON.stringify({mode:write?'format':'format-check',full_files:full,scoped_file:file}));
}
async function compareLint(){
 const {ESLint}=require(path.join(root,'node_modules/eslint'));const engine=new ESLint({cwd:root});
 const report=[];
 for(const file of ['src/lib/store-admin.functions.ts','src/routes/admin.store.automation.tsx']){
  const original=cp.execFileSync('git',['show',base+':'+file],{cwd:root,encoding:'utf8'});
  const current=fs.readFileSync(path.join(root,file),'utf8');
  const oldResult=(await engine.lintText(original,{filePath:path.join(root,file)}))[0];
  const newResult=(await engine.lintText(current,{filePath:path.join(root,file)}))[0];
  const key=(m,s)=>JSON.stringify([m.ruleId,m.severity,m.message,s.split(/\r?\n/)[(m.line??1)-1]?.trim()]);
  const counts=new Map();for(const m of oldResult.messages){const k=key(m,original);counts.set(k,(counts.get(k)||0)+1);}
  let outsidePreserved=null;const ranges=[];
  function outside(text){for(const [from,to] of [['    // 3 + 8.','    // 4. Payment ledger'],['export const getAutomationJobs =','// ============ ORDER TRANSITIONS']]){const a=text.indexOf(from),b=text.indexOf(to,a);if(a<0||b<=a)throw Error('Owned source boundary missing');text=text.slice(0,a)+'<OWNED-REGION>'+text.slice(b)}return text.replace(/\r\n/g,'\n')}
  if(file==='src/lib/store-admin.functions.ts'){
   outsidePreserved=outside(original)===outside(current);if(!outsidePreserved)throw Error('Unowned reader source changed');
   for(const [from,to] of [['    // 3 + 8.','    // 4. Payment ledger'],['export const getAutomationJobs =','// ============ ORDER TRANSITIONS']]){const a=current.indexOf(from),b=current.indexOf(to,a);ranges.push([a,b]);}
  }
  const added=[],unchanged_region_findings=[];
  for(const m of newResult.messages){
   const k=key(m,current),n=counts.get(k)||0;
   if(n){counts.set(k,n-1);continue}
   const offset=current.split('\n').slice(0,(m.line??1)-1).reduce((n,s)=>n+s.length+1,0)+(m.column??1)-1;
   const fix=m.fix?.range??[offset,offset];
   const inOwned=ranges.some(([a,b])=>offset>=a&&offset<b||fix[0]<b&&fix[1]>a);
   // Prettier groups its whole-file diff differently after an owned edit.
   // Identical unowned bytes are baseline formatting, never an ownership excuse.
   if(outsidePreserved===true&&m.ruleId==='prettier/prettier'&&!inOwned)unchanged_region_findings.push(m);else added.push(m);
  }
  report.push({file,baseline_count:oldResult.messages.length,candidate_count:newResult.messages.length,outside_preserved:outsidePreserved,unchanged_region_findings,added,baseline:oldResult.messages,candidate:newResult.messages});
 }
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'scoped-lint-comparison.json'),JSON.stringify({base,report},null,2)+'\n');
 console.log(JSON.stringify(report.map(r=>({file:r.file,baseline_count:r.baseline_count,candidate_count:r.candidate_count,new_findings:r.added}))));
 if(report.some(r=>r.added.length))throw Error('New lint findings');
}
(async()=>{if(process.argv[2]==='format')await formattedFiles(true);else if(process.argv[2]==='format-check')await formattedFiles(false);else if(process.argv[2]==='lint')await compareLint();else throw Error('Unknown check')})().catch(e=>{console.error(String(e));process.exitCode=1});
