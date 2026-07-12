#!/usr/bin/env node
/**
 * Validate tests/security/role-matrix.json against its JSON Schema and the
 * cross-field rules the e2e/role-matrix tests rely on. Prints friendly,
 * actionable errors and exits non-zero on any failure so CI fails fast.
 *
 * Usage: node scripts/validate-role-matrix.mjs
 */
import { readFileSync } from "node:fs";
import Ajv from "ajv";

const MATRIX = "tests/security/role-matrix.json";
const SCHEMA = "tests/security/role-matrix.schema.json";

const matrix = JSON.parse(readFileSync(MATRIX, "utf8"));
const schema = JSON.parse(readFileSync(SCHEMA, "utf8"));

const ajv = new Ajv({ allErrors: true, allowUnionTypes: true, strict: false });
const validate = ajv.compile(schema);
const ok = validate(matrix);

const errors = [];
if (!ok) {
  for (const err of validate.errors ?? []) {
    errors.push(`✗ ${MATRIX}${err.instancePath || ""} ${err.message}`);
  }
}

// Cross-field rule: every role referenced by functions[].callableBy must exist.
const roleNames = new Set(Object.keys(matrix.roles ?? {}));
for (const [fn, def] of Object.entries(matrix.functions ?? {})) {
  for (const role of def.callableBy ?? []) {
    if (!roleNames.has(role)) {
      errors.push(
        `✗ functions.${fn}.callableBy references unknown role "${role}". Add it under roles.${role}.`,
      );
    }
  }
}

// Cross-field rule: every errorMappings[].code must match a known DataErrorCode
// (already enforced by schema enum) — also flag duplicates.
const seen = new Map();
for (const { raw } of matrix.errorMappings ?? []) {
  if (seen.has(raw)) errors.push(`✗ errorMappings has duplicate "raw" string: "${raw}"`);
  seen.set(raw, true);
}

if (errors.length) {
  console.error(`role-matrix validation FAILED (${errors.length}):\n`);
  errors.forEach((e) => console.error("  " + e));
  console.error(`\nFix ${MATRIX} and re-run \`node scripts/validate-role-matrix.mjs\`.`);
  process.exit(1);
}

console.log(
  `OK — role-matrix valid (${roleNames.size} roles, ${Object.keys(matrix.functions).length} functions, ${matrix.errorMappings.length} mappings).`,
);
