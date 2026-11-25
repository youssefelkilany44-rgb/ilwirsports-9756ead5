const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto');
const root = 'D:/app/ilwir-omnicommerce-agent04-article-types-r10';
const out = path.join(root, 'specs/omnicommerce-agent04-growth/evidence/r10-article-types');
const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');
const git = (...args) => cp.execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
if (git('rev-parse','HEAD') !== '7e10bc22b66471c138c3aea22f7c970d2f52b18d' || git('branch','--show-current') !== 'feat/omnicommerce-04-article-types-r10') throw Error('Changed worktree identity');
const checked = JSON.parse(fs.readFileSync(path.join(out,'run01-receipt.json'),'utf8'));
if (checked.state !== 'FOCUSED_FAILED' || checked.release_census.length || !checked.released) throw Error('Prior run not terminal and released');
const reportPath = path.join(out,'scoped-lint-comparison.json');
const report = JSON.parse(fs.readFileSync(reportPath,'utf8'));
const savePath = path.join(out,'run01-lint-fixes.json');
if (fs.existsSync(savePath)) throw Error('Existing fix receipt; inspect actual state before retry');
const plans = [];
for (const item of report.report) {
  if (!item.added.length) continue;
  const file = path.join(root,item.file), before = fs.readFileSync(file,'utf8');
  if (sha256(before) !== checked.source_hashes[item.file]) throw Error('Source drift: '+item.file);
  const fixes = item.added.map(message => {
    if (message.ruleId !== 'prettier/prettier' || !message.fix) throw Error('Not a safe formatting finding: '+item.file);
    return message.fix;
  }).sort((a,b)=>b.range[0]-a.range[0]);
  let after = before, upper = before.length;
  for (const fix of fixes) {
    if (fix.range[0] < 0 || fix.range[0] > fix.range[1] || fix.range[1] > upper) throw Error('Overlapping or invalid fix ranges: '+item.file);
    after = after.slice(0,fix.range[0])+fix.text+after.slice(fix.range[1]); upper = fix.range[0];
  }
  plans.push({file:item.file,before:sha256(before),after:sha256(after),findings:item.added.length,content:after});
}
fs.copyFileSync(reportPath,path.join(out,'run01-scoped-lint-comparison.json'),fs.constants.COPYFILE_EXCL);
for (const plan of plans) fs.writeFileSync(path.join(root,plan.file),plan.content,'utf8');
const receipt = {at:new Date().toISOString(),base:checked.sha,source_report:'run01-scoped-lint-comparison.json',plans:plans.map(({content,...plan})=>plan)};
fs.writeFileSync(savePath,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(receipt));
