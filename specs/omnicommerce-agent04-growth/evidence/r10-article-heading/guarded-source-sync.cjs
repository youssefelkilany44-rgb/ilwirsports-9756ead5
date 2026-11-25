const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto');
const root = 'D:/app/ilwir-omnicommerce-agent04-article-heading-r10';
const bus = 'D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce';
const payloadPath = path.join(bus, 'R10-AGENT04-ARTICLE-HEADING-green-source-payload.json');
const payloadBytes = fs.readFileSync(payloadPath), payload = JSON.parse(payloadBytes);
const digest = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const git = (...args) => cp.execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
if (git('rev-parse', 'HEAD') !== payload.base || git('branch', '--show-current') !== payload.branch) throw Error('Worktree identity changed');
const out = path.join(root, 'specs/omnicommerce-agent04-growth/evidence/r10-article-heading');
const redBytes = fs.readFileSync(path.join(out, 'red02-receipt.json')), red = JSON.parse(redBytes);
if (red.sha !== payload.base || red.tests?.total !== 28 || red.tests?.failed !== 18 || red.exit_code !== 1 || !red.released || red.release_census?.length !== 0) throw Error('Real baseline reproduction required');
const allowed = ['src/lib/article-public-evidence.server.ts', 'src/test/omnicommerce-article-public-evidence.test.ts'];
if (payload.files.length !== 2 || payload.files.some((file, i) => file.path !== allowed[i])) throw Error('Unexpected scope');
const receiptPath = path.join(out, 'green-sync-receipt.json');
if (fs.existsSync(receiptPath)) throw Error('Existing sync receipt; inspect before retrying');
for (const file of payload.files) {
  const current = fs.readFileSync(path.join(root, file.path));
  if (digest(current) !== file.expected_sha256 || red.source_hashes[file.path] !== file.expected_sha256 || digest(Buffer.from(file.content)) !== file.sha256) throw Error('Owned source hash changed: ' + file.path);
}
for (const file of payload.files) {
  const snapshot = path.join(out, file.path.includes('/test/') ? 'red02-test.snapshot.txt' : 'red02-source.baseline.txt');
  fs.writeFileSync(snapshot, fs.readFileSync(path.join(root, file.path)), { flag: 'wx' });
}
for (const file of payload.files) fs.writeFileSync(path.join(root, file.path), file.content);
const receipt = { at: new Date().toISOString(), worktree: root, branch: payload.branch, base: payload.base, payload_sha256: digest(payloadBytes), red_receipt_sha256: digest(redBytes), files: payload.files.map(({path: file, expected_sha256, sha256}) => ({path: file, expected_sha256, sha256, actual_sha256: digest(fs.readFileSync(path.join(root, file)))})), status: git('status', '--short') };
fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(receipt));
