const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path'),crypto=require('node:crypto');
const root='D:/app/ilwir-omnicommerce-agent04-paid-job-read-r11';
const bus='D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce';
const leasePath=path.join(bus,'HEAVY-VALIDATION-LEASE.json');
const mode=process.argv[2],label=process.argv[3];
if(mode!=='green'||!/^green-\d\d$/.test(label||''))throw Error('Expected green and unique label');
const sha=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(sha!=='4f6f1c35c34877d35c3504ab2d420a9116b865af')throw Error('Worktree HEAD changed');
function activeHeavy(){
 const command="$ErrorActionPreference='Stop'; $rows=@(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object { $_.Name -match '^(node|bun)(\\.exe)?$' } | Select-Object ProcessId,ParentProcessId,CreationDate,CommandLine); ConvertTo-Json -InputObject $rows -Compress";
 const raw=cp.execFileSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',windowsHide:true,timeout:15000}).trim();
 if(!raw)throw Error('No verifiable process census');
 const rows=JSON.parse(raw);if(!Array.isArray(rows))throw Error('Invalid process census');
 if(rows.some(p=>!Number.isInteger(p.ProcessId)||!p.CreationDate||typeof p.CommandLine!=='string'||!p.CommandLine.trim()))throw Error('Process identity unavailable');
 return rows.filter(p=>/typescript[/\\](?:bin|lib)[/\\]tsc|pre-push-main-guard|vitest|tinypool|eslint[/\\]bin[/\\]eslint|prettier[/\\]bin/i.test(p.CommandLine));
}
const inventory=activeHeavy();
if(inventory.length)throw Error('Foreign validation process active: '+JSON.stringify(inventory));
if(fs.existsSync(leasePath))throw Error('Validation lease is already held');
async function confirmCompletion(){
 const deadline=Date.now()+20000;
 while(true){
  const remaining=activeHeavy();
  if(!remaining.length)return {verified:true,processes:[],checked:new Date().toISOString()};
  if(Date.now()>=deadline)return {verified:false,processes:remaining,checked:new Date().toISOString()};
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
}
const out=path.join(root,'specs/omnicommerce-agent04-growth/evidence/r11-paid-job-read');
fs.mkdirSync(out,{recursive:true});
const receiptFile=path.join(out,label+'-receipt.json');
if(fs.existsSync(receiptFile))throw Error('Evidence label already used; do not overwrite');
const leaseId=crypto.randomUUID(),prefix='R11-paid-job-read-'+label+'-'+Date.now();
const receipt={lease_id:leaseId,owner:'Agent04/observation_resume',worktree:root,sha,wrapper_pid:process.pid,state:'FOCUSED_RUNNING',mode,label,started:new Date().toISOString(),expires:new Date(Date.now()+10*60000).toISOString(),steps:[],command:'512MB sequential focused source checks and single-worker Vitest; no full TypeScript/build'};
const fd=fs.openSync(leasePath,'wx');fs.writeFileSync(fd,JSON.stringify(receipt,null,2)+'\n');fs.closeSync(fd);
function owns(){try{return JSON.parse(fs.readFileSync(leasePath,'utf8')).lease_id===leaseId}catch{return false}}
function update(){if(!owns())throw Error('Lease ownership changed');fs.writeFileSync(leasePath,JSON.stringify(receipt,null,2)+'\n')}
const owned=["src/components/admin/StoreBackgroundJobsPanel.tsx", "src/lib/mcp/tools/store-get-background-jobs.ts", "src/lib/store/background-jobs.server.ts", "src/lib/store/background-jobs.ts", "src/lib/store-background-jobs.functions.ts", "src/test/fixtures/paid-job-read.ts", "src/test/omnicommerce-paid-job-contract.test.ts", "src/test/omnicommerce-paid-job-mcp.test.ts", "src/test/omnicommerce-paid-job-reader.test.ts", "src/test/omnicommerce-paid-job-ui.test.tsx", "src/routes/admin.store.automation.tsx", "src/test/omnicommerce-webhook-observation-ui.test.tsx"];
const fingerprint=()=>Object.fromEntries(owned.map(file=>[file,fs.existsSync(path.join(root,file))?crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex'):null]));
receipt.source_hashes_before=fingerprint();update();console.log(JSON.stringify({state:receipt.state,mode,label,lease_id:leaseId,wrapper_pid:process.pid,sha,started:receipt.started}));
async function step(name,args){
 const log=path.join(bus,prefix+'-'+name+'.log'),fd=fs.openSync(log,'w');
 const child=cp.spawn(process.execPath,args,{cwd:root,env:{...process.env,NODE_OPTIONS:'--max-old-space-size=512'},stdio:['ignore',fd,fd]});
 receipt.pid=child.pid;receipt.log=log;receipt.active_step=name;update();
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',resolve)});fs.closeSync(fd);
 receipt.steps.push({label:name,command:[process.execPath,...args],pid:child.pid,exit:code,log,finished:new Date().toISOString()});update();console.log(JSON.stringify(receipt.steps.at(-1)));return code===0?0:1;
}
(async()=>{
 let code=1;
 try{
  if(mode==='green'){
   const helper=path.join(bus,'R11-paid-job-read-source-check.cjs');
   code=await step('format',[helper,'format']);if(code)return;
   const strict=owned.filter(p=>!['src/lib/store-admin.functions.ts','src/routes/admin.store.automation.tsx'].includes(p));
   code=await step('lint',['node_modules/eslint/bin/eslint.js',...strict]);if(code)return;
   code=await step('baseline-lint',[helper,'lint',label]);if(code)return;
   code=await step('format-check',[helper,'format-check']);if(code)return;
  }
  const tests=owned.filter(p=>/\.test\.tsx?$/.test(p));
  code=await step('focused',['node_modules/vitest/vitest.mjs','run',...tests,'--maxWorkers=1','--minWorkers=1','--no-file-parallelism','--reporter=default','--reporter=json','--outputFile='+path.join(out,label+'-tests.json')]);
 }catch(e){receipt.error=String(e);code=1}
 finally{
  receipt.state=code===0?'FOCUSED_FINISHED':'FOCUSED_FAILED';receipt.exit_code=code;receipt.finished=new Date().toISOString();receipt.source_hashes=fingerprint();
  fs.writeFileSync(receiptFile,JSON.stringify(receipt,null,2)+'\n');
  try{receipt.child_completion=await confirmCompletion()}catch(error){receipt.child_completion={verified:false,error:String(error),checked:new Date().toISOString()}}
  if(!receipt.child_completion.verified){code=1;receipt.state='BLOCKED_CHILD_COMPLETION';receipt.exit_code=1;receipt.recovery_required=true;if(owns())update()}
  if(receipt.child_completion.verified&&owns()){fs.unlinkSync(leasePath);receipt.released=new Date().toISOString()}
  else if(!owns()){code=1;receipt.state='BLOCKED_LEASE_OWNERSHIP';receipt.exit_code=1;receipt.recovery_required=true}
  fs.writeFileSync(receiptFile,JSON.stringify(receipt,null,2)+'\n');fs.appendFileSync(path.join(bus,'HEAVY-VALIDATION-HISTORY.jsonl'),JSON.stringify(receipt)+'\n');
  console.log(JSON.stringify({state:receipt.state,exit_code:code,receipt:receiptFile,released:receipt.released}));process.exitCode=code;
 }
})().catch(e=>{console.error(String(e));process.exitCode=1});
