#!/usr/bin/env node
// 021 T056 / FR-034 — fail the push gate when an env file carries a key that is
// not on the public allow-list. Reports KEY NAMES ONLY: a violating value is
// never printed, so the scanner's own output cannot leak a secret.
const fs = require("node:fs");
const path = require("node:path");

// Public, client-safe identifiers only — the owner allow-list from 021 T056, as written:
// `*_PUBLISHABLE_KEY`, `*_URL`, `*_PROJECT_ID`, and one exact Mapbox public token.
// Anything else is treated as a secret. Limit: `*_URL` admits any URL-valued key, so a
// credential-bearing URL is not detected by name alone (recorded in the lane evidence).
const ALLOWED = [
  /^[A-Z][A-Z0-9_]*_PUBLISHABLE_KEY$/,
  /^[A-Z][A-Z0-9_]*_URL$/,
  /^[A-Z][A-Z0-9_]*_PROJECT_ID$/,
  /^VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN$/,
];

function isAllowed(key) {
  return ALLOWED.some((pattern) => pattern.test(key));
}

function envFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => /^\.env(\..+)?$/.test(name) && name !== ".env.example")
    .map((name) => path.join(dir, name));
}

// Returns { file, violations: [keyName, ...] }. Never returns or prints a value.
function scanFile(file) {
  const violations = [];
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (!match) continue;
    if (!isAllowed(match[1])) violations.push(match[1]);
  }
  return { file, violations };
}

function scanDir(dir) {
  return envFiles(dir).map(scanFile);
}

module.exports = { ALLOWED, isAllowed, scanFile, scanDir };

if (require.main === module) {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  const results = scanDir(root);
  let failed = false;
  for (const { file, violations } of results) {
    if (violations.length === 0) {
      console.log(`PASS ${path.basename(file)}`);
      continue;
    }
    failed = true;
    console.log(`FAIL ${path.basename(file)}: non-public key name(s): ${violations.join(", ")}`);
  }
  if (results.length === 0) console.log("PASS no env files present");
  process.exitCode = failed ? 1 : 0;
}
