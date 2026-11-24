'use strict';
const { readdirSync } = require('node:fs');
const { resolve } = require('node:path');
function duplicateVersions(files) {
  const versions = new Map();
  for (const name of files) {
    if (!/\.sql$/i.test(name)) continue;
    const match = /^(\d+)_/.exec(name);
    if (!match) throw new Error(`Invalid migration filename: ${name}`);
    const version = match[1];
    const list = versions.get(version) || [];
    list.push(name);
    versions.set(version, list);
  }
  return [...versions.entries()].filter(([, names]) => names.length > 1)
    .map(([version, names]) => ({ version, files: names.sort() }));
}
function assertUniqueVersions(files) {
  const collisions = duplicateVersions(files);
  if (collisions.length) throw new Error('Duplicate migration versions: ' + collisions.map(({version, files}) => `${version}: ${files.join(', ')}`).join('; '));
}
if (require.main === module) {
  try {
    const files = readdirSync(resolve(__dirname, '../supabase/migrations'), { withFileTypes: true }).filter(x => x.isFile()).map(x => x.name);
    assertUniqueVersions(files);
    console.log(`MIGRATION VERSION GUARD: OK (${files.filter(x => /\.sql$/i.test(x)).length} SQL files)`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { duplicateVersions, assertUniqueVersions };
