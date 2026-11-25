const fs = require('node:fs'), cp = require('node:child_process'), path = require('node:path'), crypto = require('node:crypto');
const root = 'D:/app/ilwir-omnicommerce-agent04-article-heading-r10';
const bus = 'D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce';
const base = 'be8c825e6b77de09eddf30e656d3e192103bb680';
const scope = JSON.parse(fs.readFileSync(path.join(bus, 'R10-AGENT04-ARTICLE-HEADING-check-scope.json'), 'utf8'));
const label = process.argv[2];
if (!/^(red|green)\d\d$/.test(label || '')) throw Error('Pass a unique runNN label; never overwrite an uncertain run');
process.env.ILWIR_ARTICLE_HEADING_RUN = label;
const git = (...args) => cp.execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
if (git('rev-parse', 'HEAD') !== base || git('branch', '--show-current') !== 'feat/omnicommerce-04-article-heading-r10') throw Error('Worktree identity changed');
if (label.startsWith('red') && crypto.createHash('sha256').update(fs.readFileSync(path.join(root, scope.source[0]))).digest('hex') !== 'eecd92802c48ffb9ef4c4e57a8a08bba64aec2db7777f09e88aa71cb44efcfb9') throw Error('Red reproduction must use exact reviewed baseline source');
const observedChildren = [];
function census() {
  const owned = observedChildren.length ? observedChildren.join(',') : '-1';
  const script = `$ErrorActionPreference = 'Stop'; $all = @(Get-CimInstance Win32_Process -ErrorAction Stop); $tracked = @(${owned}); do { $descendants = @($all | Where-Object { $_.ParentProcessId -in $tracked -and $_.ProcessId -notin $tracked }); $tracked += @($descendants | Select-Object -ExpandProperty ProcessId) } while ($descendants.Count -gt 0); $all | Where-Object { $_.ProcessId -ne ${process.pid} -and ($_.ProcessId -in $tracked -or ($_.Name -in @('node.exe','bun.exe') -and $_.CommandLine -match 'vitest|tinypool|typescript.*tsc|pre-push-main-guard|eslint|ARTICLE-HEADING-source-check')) } | Select-Object ProcessId,ParentProcessId,CreationDate,Name,CommandLine | ConvertTo-Json -Compress`;
  const text = cp.execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
  if (!text) return [];
  const result = JSON.parse(text);
  return Array.isArray(result) ? result : [result];
}
const active = census();
if (active.length) throw Error('Foreign validation active: ' + JSON.stringify(active));
const out = path.join(root, 'specs/omnicommerce-agent04-growth/evidence/r10-article-heading');
fs.mkdirSync(out, { recursive: true });
const receiptPath = path.join(out, label + '-receipt.json');
if (fs.existsSync(receiptPath)) throw Error('Receipt already exists; recover it before another run');
const leasePath = path.join(bus, 'HEAVY-VALIDATION-LEASE.json');
const leaseId = crypto.randomUUID(), prefix = 'R10-AGENT04-ARTICLE-HEADING-' + label + '-' + Date.now();
const receipt = {
  lease_id: leaseId, owner: 'Agent04/article_types_resume', worktree: root,
  branch: 'feat/omnicommerce-04-article-heading-r10', sha: base, wrapper_pid: process.pid,
  state: 'FOCUSED_RUNNING', label, started: new Date().toISOString(),
  expires: new Date(Date.now() + 10 * 60000).toISOString(), steps: [],
  command: '512MB sequential scoped source checks and one single-worker actual observer Vitest suite; no compiler/build/provider',
};
const leaseFile = fs.openSync(leasePath, 'wx');
fs.writeFileSync(leaseFile, JSON.stringify(receipt, null, 2) + '\n');
fs.closeSync(leaseFile);
const owns = () => { try { return JSON.parse(fs.readFileSync(leasePath, 'utf8')).lease_id === leaseId; } catch { return false; } };
const update = () => { if (!owns()) throw Error('Lease owner changed'); fs.writeFileSync(leasePath, JSON.stringify(receipt, null, 2) + '\n'); };
const fingerprint = () => Object.fromEntries([...scope.source, ...scope.strict].map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
async function step(name, args) {
  const log = path.join(bus, prefix + '-' + name + '.log'), output = fs.openSync(log, 'wx');
  const started = new Date().toISOString();
  const child = cp.spawn(process.execPath, args, { cwd: root, env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=512' }, stdio: ['ignore', output, output] });
  if (child.pid) observedChildren.push(child.pid);
  receipt.active_step = name; receipt.pid = child.pid; receipt.log = log; update();
  let code;
  try { code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); }); }
  finally { fs.closeSync(output); }
  receipt.steps.push({ label: name, command: [process.execPath, ...args], pid: child.pid, started, finished: new Date().toISOString(), exit: code, log });
  receipt.active_step = null; receipt.pid = null; update();
  console.log(JSON.stringify(receipt.steps.at(-1)));
  return code === 0 ? 0 : 1;
}
(async () => {
  let code = 1;
  try {
    receipt.source_hashes_before = fingerprint(); update();
    console.log(JSON.stringify({ state: receipt.state, label, lease_id: leaseId, wrapper_pid: process.pid, sha: base, started: receipt.started }));
    const helper = path.join(bus, 'R10-AGENT04-ARTICLE-HEADING-source-check.cjs');
    code = await step('format', [helper, 'format']); if (code) return;
    code = await step('strict-lint', [path.join(root, 'node_modules/eslint/bin/eslint.js'), ...scope.strict]); if (code) return;
    code = await step('baseline-lint', [helper, 'lint']); if (code) return;
    code = await step('format-check', [helper, 'format-check']); if (code) return;
    const testsPath = path.join(out, label + '-tests.json');
    code = await step('focused', [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...scope.tests, '--maxWorkers=1', '--minWorkers=1', '--no-file-parallelism', '--reporter=default', '--reporter=json', '--outputFile=' + testsPath]);
    if (fs.existsSync(testsPath)) { const report = JSON.parse(fs.readFileSync(testsPath, 'utf8')); receipt.tests = { total: report.numTotalTests, passed: report.numPassedTests, failed: report.numFailedTests, pending: report.numPendingTests, report: testsPath }; }
  } catch (error) { receipt.error = String(error); code = 1; }
  finally {
    receipt.finished = new Date().toISOString();
    try { receipt.source_hashes = fingerprint(); } catch (error) { receipt.hash_error = String(error); code = 1; }
    try { receipt.release_census = census(); } catch (error) { receipt.census_error = String(error); code = 1; }
    const releaseSafe = !receipt.census_error && receipt.release_census?.length === 0;
    if (!releaseSafe) { receipt.error = 'Child/process census unresolved; preserve lease for inspected recovery'; code = 1; }
    receipt.state = code === 0 ? 'FOCUSED_FINISHED' : 'FOCUSED_FAILED'; receipt.exit_code = code;
    fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    if (owns() && releaseSafe) {
      fs.unlinkSync(leasePath); receipt.released = new Date().toISOString();
      fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
      fs.appendFileSync(path.join(bus, 'HEAVY-VALIDATION-HISTORY.jsonl'), JSON.stringify(receipt) + '\n');
    }
    console.log(JSON.stringify({ state: receipt.state, exit_code: code, receipt: receiptPath, released: receipt.released ?? null }));
    process.exitCode = code;
  }
})().catch(error => { console.error(String(error)); process.exitCode = 1; });
