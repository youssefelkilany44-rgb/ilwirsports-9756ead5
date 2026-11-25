'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assertUniqueVersions, duplicateVersions } = require('./verify-unique-migration-versions.cjs');
test('accepts distinct versions and ignores non-SQL files', () => {
  assert.doesNotThrow(() => assertUniqueVersions(['20261124183000_variant.sql', '20261124183050_workflows.sql', 'README.md']));
});
test('rejects collision across separate names including uppercase SQL', () => {
  const files = ['20261124183000_variant.sql', '20261124183000_workflows.SQL'];
  assert.deepEqual(duplicateVersions(files), [{version:'20261124183000', files:files.sort()}]);
  assert.throws(() => assertUniqueVersions(files), /Duplicate migration versions: 20261124183000/);
});
test('rejects malformed SQL file rather than ignoring it', () => {
  assert.throws(() => assertUniqueVersions(['workflows.sql']), /Invalid migration filename/);
});
