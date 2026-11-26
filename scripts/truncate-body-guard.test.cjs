'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { containsTruncateInDollarBody: detected } = require('./truncate-body-guard.cjs');
const cases = [
  ['direct', 'AS $$ BEGIN TRUNCATE TABLE foo; END $$', true],
  ['dynamic', "AS $fn$ BEGIN EXECUTE 'TRUNCATE TABLE foo'; END $fn$", true],
  ['nested', 'AS $fn$ BEGIN EXECUTE $query$TRUNCATE foo$query$; END $fn$', true],
  ['mixed case', 'AS $$ TrUnCaTe foo; $$', true],
  ['trigger event between bodies', 'AS $fn$ BEGIN RAISE EXCEPTION \'immutable\'; END $fn$; CREATE TRIGGER deny BEFORE TRUNCATE ON t EXECUTE FUNCTION f(); AS $fn$ BEGIN RETURN NEW; END $fn$;', false],
  ['different tags', 'AS $one$ SELECT 1 $one$; BEFORE TRUNCATE ON t; AS $two$ SELECT 2 $two$;', false],
  ['line comment', 'AS $$ -- TRUNCATE t;\n SELECT 1; $$', false],
];
for (const [name, source, expected] of cases) test(name, () => assert.equal(detected(source), expected));
