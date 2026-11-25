const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const root = 'D:/app/ilwir-omnicommerce-agent04-article-types-r10';
const bus = 'D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce';
const base = '7e10bc22b66471c138c3aea22f7c970d2f52b18d';
const scope = JSON.parse(fs.readFileSync(path.join(bus, 'R10-AGENT04-ARTICLE-TYPES-check-scope.json'), 'utf8'));
const out = path.join(root, 'specs/omnicommerce-agent04-growth/evidence/r10-article-types');
async function format(write) {
  const prettier = require(path.join(root, 'node_modules/prettier'));
  for (const file of scope.strict) {
    const fp = path.join(root, file), before = fs.readFileSync(fp, 'utf8');
    const after = await prettier.format(before, { ...await prettier.resolveConfig(fp), filepath: fp });
    if (write) fs.writeFileSync(fp, after); else if (before !== after) throw Error('Formatting differs: ' + file);
  }
  console.log(JSON.stringify({ mode: write ? 'format' : 'format-check', files: scope.strict }));
}
async function compareLint() {
  const { ESLint } = require(path.join(root, 'node_modules/eslint'));
  const engine = new ESLint({ cwd: root }), report = [];
  const key = (message, text) => JSON.stringify([message.ruleId, message.severity, message.message, text.split(/\r?\n/)[(message.line ?? 1) - 1]?.trim()]);
  for (const file of scope.source) {
    const original = cp.execFileSync('git', ['show', base + ':' + file], { cwd: root, encoding: 'utf8' });
    const current = fs.readFileSync(path.join(root, file), 'utf8');
    const before = (await engine.lintText(original, { filePath: path.join(root, file) }))[0];
    const after = (await engine.lintText(current, { filePath: path.join(root, file) }))[0];
    const counts = new Map();
    for (const message of before.messages) { const k = key(message, original); counts.set(k, (counts.get(k) || 0) + 1); }
    const added = [];
    for (const message of after.messages) { const k = key(message, current), count = counts.get(k) || 0; if (count) counts.set(k, count - 1); else added.push(message); }
    report.push({ file, baseline_count: before.messages.length, candidate_count: after.messages.length, added, baseline: before.messages, candidate: after.messages });
  }
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'scoped-lint-comparison.json'), JSON.stringify({ base, report }, null, 2) + '\n');
  console.log(JSON.stringify(report.map(item => ({ file: item.file, baseline_count: item.baseline_count, candidate_count: item.candidate_count, new_findings: item.added }))));
  if (report.some(item => item.added.length)) throw Error('New lint findings must be corrected before continuing');
}
(async () => {
  if (process.argv[2] === 'format') await format(true);
  else if (process.argv[2] === 'format-check') await format(false);
  else if (process.argv[2] === 'lint') await compareLint();
  else throw Error('Unknown source check');
})().catch(error => { console.error(String(error)); process.exitCode = 1; });
