'use strict';
// Match each complete dollar-quoted body independently; never span two bodies.
// Keep the conservative keyword check within each body, including dynamic SQL.
function containsTruncateInDollarBody(sql) {
  const code = sql.replace(/--[^\n]*/g, '');
  for (const match of code.matchAll(/(\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$)([\s\S]*?)\1/g)) {
    if (/\bTRUNCATE\b/i.test(match[2])) return true;
  }
  return false;
}
module.exports = { containsTruncateInDollarBody };
