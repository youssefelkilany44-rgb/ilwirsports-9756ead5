const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto');
const root='D:/app/ilwir-omnicommerce-agent04-paid-job-read-r11',base='4f6f1c35c34877d35c3504ab2d420a9116b865af';
const files=["src/components/admin/StoreBackgroundJobsPanel.tsx", "src/lib/mcp/tools/store-get-background-jobs.ts", "src/lib/store/background-jobs.server.ts", "src/lib/store/background-jobs.ts", "src/lib/store-background-jobs.functions.ts", "src/test/fixtures/paid-job-read.ts", "src/test/omnicommerce-paid-job-contract.test.ts", "src/test/omnicommerce-paid-job-mcp.test.ts", "src/test/omnicommerce-paid-job-reader.test.ts", "src/test/omnicommerce-paid-job-ui.test.tsx", "src/routes/admin.store.automation.tsx", "src/test/omnicommerce-webhook-observation-ui.test.tsx"];
const out=path.join(root,'specs/omnicommerce-agent04-growth/evidence/r11-paid-job-read');
const route='src/routes/admin.store.automation.tsx';
function wiring(){
 const changes=[
  [route,['import { StoreBackgroundJobsPanel } from "@/components/admin/StoreBackgroundJobsPanel";\n','      <StoreBackgroundJobsPanel />\n']],
  ['src/test/omnicommerce-webhook-observation-ui.test.tsx',['vi.mock("@/components/admin/StoreBackgroundJobsPanel", () => ({\n  StoreBackgroundJobsPanel: () => <div data-testid="preserved-paid-job-panel" />,\n}));\n','    expect(screen.getByTestId("preserved-paid-job-panel")).toBeTruthy();\n']],
 ];
 const result=[];
 for(const [file,additions] of changes){const original=cp.execFileSync('git',['show',base+':'+file],{cwd:root,encoding:'utf8'}).replace(/\r\n/g,'\n');let current=fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');for(const line of additions){if(current.split(line).length!==2)throw Error('Exact additive wiring missing: '+file);current=current.replace(line,'');}if(current!==original)throw Error('Unowned wiring source changed: '+file);result.push({file,only_exact_additions:true,unchanged_base_sha256:crypto.createHash('sha256').update(original).digest('hex')});}
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'owned-wiring-proof.json'),JSON.stringify({base,result},null,2)+'\n');return result;
}
async function lint(){
 wiring();const {ESLint}=require(path.join(root,'node_modules/eslint'));const engine=new ESLint({cwd:root});
 const original=cp.execFileSync('git',['show',base+':'+route],{cwd:root,encoding:'utf8'}),current=fs.readFileSync(path.join(root,route),'utf8');
 const old=(await engine.lintText(original,{filePath:path.join(root,route)}))[0],now=(await engine.lintText(current,{filePath:path.join(root,route)}))[0];
 const key=(m,s)=>JSON.stringify([m.ruleId,m.severity,m.message,s.split(/\r?\n/)[(m.line??1)-1]?.trim()]);const counts=new Map();for(const m of old.messages){const k=key(m,original);counts.set(k,(counts.get(k)||0)+1);}const added=[];for(const m of now.messages){const k=key(m,current),count=counts.get(k)||0;if(count)counts.set(k,count-1);else added.push(m);}
 const report={base,route,baseline_count:old.messages.length,candidate_count:now.messages.length,added,baseline:old.messages,candidate:now.messages};const label=process.argv[3];if(!/^green-\d\d$/.test(label||''))throw Error('Exact evidence label required');fs.writeFileSync(path.join(out,label+'-route-lint.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({baseline_count:old.messages.length,candidate_count:now.messages.length,added}));if(added.length)throw Error('New route lint finding');
}
(async()=>{
 if(process.argv[2]==='lint'){await lint();return;}
 const prettier=require(path.join(root,'node_modules/prettier'));
 const write=process.argv[2]==='format';if(!write&&process.argv[2]!=='format-check')throw Error('Expected format, lint or format-check');
 for(const file of files.filter(file=>file!==route)){const target=path.join(root,file),before=fs.readFileSync(target,'utf8');const after=await prettier.format(before,{...await prettier.resolveConfig(target),filepath:target});if(write)fs.writeFileSync(target,after);else if(before!==after)throw Error('Formatting differs: '+file);}
 console.log(JSON.stringify({mode:write?'format':'format-check',files,wiring:wiring()}));
})().catch(error=>{console.error(String(error));process.exitCode=1});
