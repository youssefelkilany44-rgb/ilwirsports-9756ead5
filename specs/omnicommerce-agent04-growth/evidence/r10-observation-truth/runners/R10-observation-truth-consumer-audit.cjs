const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process'), crypto = require('node:crypto');
const root = 'D:/app/ilwir-omnicommerce-agent04-observation-truth-r10';
const base = '0d5aa369ac6d15e5bafba8e19860ccc7e4846f90';
const out = path.join(root, 'specs/omnicommerce-agent04-growth/evidence/r10-observation-truth');
const ts = require(path.join(root, 'node_modules/typescript'));
const wanted = new Set(['getAutomationJobs', 'AutomationJob', 'AutomationJobState', 'AutomationSummary', 'WebhookJobRow', 'webhookRowToJob', 'summariseAutomationJobs', 'webhookObservationHealth', 'parseWebhookObservationRows']);
function command(args) {
  const result = cp.spawnSync('rg', args, { cwd: root, encoding: 'utf8', windowsHide: true });
  if (result.error || ![0, 1].includes(result.status)) throw result.error || Error(result.stderr);
  return { args: ['rg', ...args], exit: result.status, output: result.stdout };
}
const inventory = command(['--files', 'src', '-g', '*.ts', '-g', '*.tsx']);
const named = command(['-n', 'getAutomationJobs|AutomationJob(State|Summary)?|webhookRowToJob|summariseAutomationJobs|webhookObservationHealth|parseWebhookObservationRows', 'src', '-g', '*.ts', '-g', '*.tsx']);
const moduleAndProperties = command(['-n', 'automation-jobs|getAutomationJobs|summary\\.(queued|running|retrying|succeeded)', 'src', '-g', '*.ts', '-g', '*.tsx']);
const oldProperties = command(['-n', 'summary\\.(queued|running|retrying|succeeded)', 'src', '-g', '*.ts', '-g', '*.tsx']);
const imports = [], reexports = [], dynamic = [], aliases = [];
let inspectedFiles = 0, candidateFiles = 0;
for (const entry of inventory.output.trim().split(/\r?\n/).filter(Boolean)) {
  const file = entry.replace(/\\/g, '/');
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  inspectedFiles++;
  if (!/automation-jobs|store-admin\.functions/.test(text)) continue;
  candidateFiles++;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const localNames = new Set();
  const hit = (node, extra = {}) => ({ file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1, text: node.getText(source), ...extra });
  const relevantModule = value => /(?:^|\/)(?:automation-jobs|store-admin\.functions)$/.test(value);
  function visit(node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && relevantModule(node.moduleSpecifier.text)) {
      const module = node.moduleSpecifier.text, binding = node.importClause?.namedBindings;
      const names = binding && ts.isNamedImports(binding) ? binding.elements.map(e => ({ imported: (e.propertyName || e.name).text, local: e.name.text })) : [];
      const namespace = binding && ts.isNamespaceImport(binding) ? binding.name.text : null;
      const selected = names.filter(e => module.endsWith('automation-jobs') || wanted.has(e.imported));
      if (selected.length || namespace || node.importClause?.name) {
        imports.push(hit(node, { module, names: selected, namespace, default: node.importClause?.name?.text || null }));
        selected.forEach(e => localNames.add(e.local));
        if (namespace) localNames.add(namespace);
        if (node.importClause?.name) localNames.add(node.importClause.name.text);
      }
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && relevantModule(node.moduleSpecifier.text)) reexports.push(hit(node));
    if (ts.isCallExpression(node) && node.arguments.some(a => ts.isStringLiteral(a) && relevantModule(a.text))) dynamic.push(hit(node));
    ts.forEachChild(node, visit);
  }
  visit(source);
  function visitAliases(node) {
    if (ts.isIdentifier(node) && localNames.has(node.text)) aliases.push(hit(node, { local: node.text, context: node.parent.getText(source).slice(0, 500) }));
    ts.forEachChild(node, visitAliases);
  }
  visitAliases(source);
}
const owned = ['src/lib/automation-jobs.ts', 'src/lib/store-admin.functions.ts', 'src/routes/admin.store.automation.tsx', 'src/test/automation-jobs.test.ts', 'src/test/automation-jobs-age.test.ts', 'src/test/omnicommerce-webhook-observation-truth.test.ts', 'src/test/omnicommerce-webhook-observation-reader.test.ts', 'src/test/omnicommerce-webhook-observation-ui.test.tsx'];
const sourceHashes = Object.fromEntries(owned.map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
const report = { generated: new Date().toISOString(), base, head: cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), worktree: root, scope: 'All src TypeScript/TSX file names; named references, module imports/reexports/dynamic literal imports and imported-alias references. AST parsing only; no compiler, build or validator.', inspectedFiles, candidateFiles, named, moduleAndProperties, oldProperties, imports, reexports, dynamic, aliases, sourceHashes };
fs.mkdirSync(out, { recursive: true });
const target = path.join(out, 'consumer-audit-resume.json');
if (fs.existsSync(target)) throw Error('Consumer evidence already exists; inspect before rerun');
fs.writeFileSync(target, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ target, inspectedFiles, candidateFiles, imports, reexports, dynamic, aliasReferences: aliases.length, oldProperties: { exit: oldProperties.exit, matches: oldProperties.output }, positiveControl: named.output.split('\n').filter(Boolean).length, sourceHashes }, null, 2));
