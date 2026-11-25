const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto'), zlib = require('node:zlib');
const root = 'D:/app/ilwir-omnicommerce-agent04-paid-job-read-r11';
const bus = 'D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce';
const base = '4f6f1c35c34877d35c3504ab2d420a9116b865af';
const out = path.join(root, 'specs/omnicommerce-agent04-growth/evidence/r11-paid-job-read');
const label = process.argv[2];
if (!/^green-\d\d$/.test(label || '')) throw Error('Expected exact successful green label');
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
function writeExact(target, data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
  if (fs.existsSync(target)) {
    if (!fs.readFileSync(target).equals(bytes)) throw Error('Different evidence already exists: ' + target);
    return;
  }
  fs.writeFileSync(target, bytes, { flag: 'wx' });
}
const receipt = JSON.parse(fs.readFileSync(path.join(out, label + '-receipt.json'), 'utf8'));
const tests = JSON.parse(fs.readFileSync(path.join(out, label + '-tests.json'), 'utf8'));
const lint = JSON.parse(fs.readFileSync(path.join(out, label + '-route-lint.json'), 'utf8'));
const wiring = JSON.parse(fs.readFileSync(path.join(out, 'owned-wiring-proof.json'), 'utf8'));
if (receipt.exit_code !== 0 || !receipt.child_completion?.verified || !receipt.released ||
    !tests.success || tests.numFailedTests || tests.numFailedTestSuites || tests.numPendingTests ||
    tests.testResults.length !== 5 || receipt.steps.some(step => step.exit !== 0) || lint.added.length ||
    wiring.base !== base || wiring.result.length !== 2 || wiring.result.some(row => !row.only_exact_additions))
  throw Error('Focused result or ownership is not a released successful candidate');
if (cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim() !== base)
  throw Error('Base changed before pin');
for (const [file, expected] of Object.entries(receipt.source_hashes))
  if (hash(fs.readFileSync(path.join(root, file))) !== expected) throw Error('Validated source changed: ' + file);
const logs = [];
fs.mkdirSync(path.join(out, 'run-output'), { recursive: true });
for (const filename of fs.readdirSync(out).filter(name => /^green-\d\d-receipt\.json$/.test(name))) {
  const prior = JSON.parse(fs.readFileSync(path.join(out, filename), 'utf8'));
  for (const step of prior.steps) {
    const bytes = fs.readFileSync(step.log), compressed = zlib.gzipSync(bytes);
    const relative = 'run-output/' + prior.label + '-' + step.label + '.txt.gz';
    writeExact(path.join(out, relative), compressed);
    if (!zlib.gunzipSync(fs.readFileSync(path.join(out, relative))).equals(bytes)) throw Error('Raw output mismatch');
    logs.push({ receipt: filename, step: step.label, exit: step.exit, source: step.log, retained: relative, raw_bytes: bytes.length, raw_sha256: hash(bytes), stored_sha256: hash(compressed) });
  }
}
fs.mkdirSync(path.join(out, 'runners'), { recursive: true });
const runners = [];
for (const name of ['R11-paid-job-read-check.cjs', 'R11-paid-job-read-source-check.cjs', 'R11-paid-job-read-finalize-evidence.cjs']) {
  const bytes = fs.readFileSync(path.join(bus, name));
  writeExact(path.join(out, 'runners', name), bytes);
  runners.push({ file: 'runners/' + name, sha256: hash(bytes) });
}
const handoffs = [];
for (const name of ['R11-AGENT04-PAID-JOB-REGISTRY-HANDOFF.md', 'R11-AGENT04-D20-OBSERVATION-CONTRACT-HANDOFF.md']) {
  const bytes = fs.readFileSync(path.join(bus, name));
  writeExact(path.join(out, name), bytes);
  handoffs.push({ file: name, sha256: hash(bytes) });
}
const refusalName = 'R11-paid-job-read-green-01-preflight-refusal.json';
const refusalBytes = fs.readFileSync(path.join(bus, refusalName));
writeExact(path.join(out, 'green-01-preflight-refusal.json'), refusalBytes);
const summary = {
  generated: new Date().toISOString(), base, label, receipt: label + '-receipt.json', receipt_sha256: hash(fs.readFileSync(path.join(out, label + '-receipt.json'))),
  lease_id: receipt.lease_id, started: receipt.started, finished: receipt.finished, released: receipt.released, child_completion: receipt.child_completion,
  tests: { total: tests.numTotalTests, passed: tests.numPassedTests, failed: tests.numFailedTests, pending: tests.numPendingTests, todo: tests.numTodoTests, file_count: tests.testResults.length,
    files: tests.testResults.map(test => ({ file: path.relative(root, test.name).replace(/\\/g, '/'), status: test.status, assertions: test.assertionResults.length, duration_ms: test.endTime - test.startTime })) },
  lint: { route: lint.route, baseline_count: lint.baseline_count, candidate_count: lint.candidate_count, added: lint.added.length }, wiring,
  source_hashes: receipt.source_hashes, logs, runners, handoffs,
  preflight_refusal: { file: 'green-01-preflight-refusal.json', sha256: hash(refusalBytes), tests: 0, lease_acquired: false },
  not_done: ['exact committed-pin independent review', 'Agent01 central registration/policy and native MCP acceptance', 'parent integrated TypeScript/full guard', 'Agent05 representative native query-plan/timing acceptance', 'Agent05 release and signed-in deployed acceptance'],
  production_mutations: false,
};
writeExact(path.join(out, label + '-validation-summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
