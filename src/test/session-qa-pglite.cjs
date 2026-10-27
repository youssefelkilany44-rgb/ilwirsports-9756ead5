// Run with NODE_PATH pointing at a node_modules containing @electric-sql/pglite.
// Real PostgreSQL regex execution, not a JS approximation or live database.
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { isQaSessionTitle, SESSION_QA_POSTGRES_PATTERN } = require('../lib/session-qa.ts');

async function main() {
  const cases = [
    ['[QA] x', true], ['event [qa] x', false], ['[qa]', true], ['qa-test', true], ['run probe', true],
    ['éprobe', true], ['probeé', true], ['猫qa-test', true], ['\u00a0[QA] x', true],
    ['\ufeffklklkk\u2028', true], ['\tKLLL\n', true], ['xqa-test', false],
    ['probe_foo', false], ['Qatar futsal night', false], ['Fastest keeper challenge', false],
    ['klklkk trailing', false], ['kllx', false], ['', false], ['Kll', false],
  ];
  const whitespace = ['\t', '\n', '\v', '\f', '\r', ' ', '\u00a0', '\u1680', ...Array.from({length: 11}, (_, i) => String.fromCharCode(0x2000 + i)), '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff'];
  for (const space of whitespace) cases.push([`${space}klklkk${space}`, true]);
  const db = new PGlite();
  try {
    for (const [title, expected] of cases) {
      const { rows } = await db.query('select $1::text ~ $2::text as matched', [title, SESSION_QA_POSTGRES_PATTERN]);
      assert.equal(isQaSessionTitle(title), expected, `JS ${JSON.stringify(title)}`);
      assert.equal(rows[0].matched, expected, `PostgreSQL ${JSON.stringify(title)}`);
    }
    const control = await db.query('select $1::text ~ $2::text as matched', ['probe', '^never-match$']);
    assert.notEqual(control.rows[0].matched, isQaSessionTitle('probe'), 'negative control must detect a broken SQL rule');
    console.log(`PASS ${cases.length} PostgreSQL/JS expected classifications + 1 negative control`);
  } finally { await db.close(); }
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
