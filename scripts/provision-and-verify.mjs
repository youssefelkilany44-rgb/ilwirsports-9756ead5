#!/usr/bin/env node
/**
 * Runs `provision:e2e-accounts`, captures the printed
 *   export NON_STAFF_E2E_EMAIL=... / NON_STAFF_E2E_PASSWORD=...
 *   export ADMIN_E2E_EMAIL=...     / ADMIN_E2E_PASSWORD=...
 * lines, injects them into the env, and then runs
 * `verify:data-access` end-to-end in the same process tree.
 *
 * Single entrypoint — used both locally and from CI:
 *   npm run e2e:provision-and-verify
 *
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in the env.
 */
import { spawn, spawnSync } from "node:child_process";
import process from "node:process";

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "❌ SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set " +
      "(needed to create/repair NON_STAFF_E2E + ADMIN_E2E accounts).",
  );
  process.exit(2);
}

console.log("▶ Step 1/2: provisioning E2E Supabase accounts…\n");

const prov = spawnSync(
  process.execPath,
  ["scripts/provision-e2e-accounts.mjs"],
  { encoding: "utf8", env: process.env },
);

// Echo provision output so users still see exactly what was created.
if (prov.stdout) process.stdout.write(prov.stdout);
if (prov.stderr) process.stderr.write(prov.stderr);

if (prov.status !== 0) {
  console.error(`\n❌ provisioning failed (exit ${prov.status}). Aborting verify.`);
  process.exit(prov.status ?? 1);
}

// Parse `export KEY='value'` lines from provision stdout.
const exportRe = /^\s*export\s+([A-Z0-9_]+)=(?:'([^']*)'|"([^"]*)"|(\S+))\s*$/gm;
const verifyEnv = { ...process.env };
let matched = 0;
for (const m of prov.stdout.matchAll(exportRe)) {
  const key = m[1];
  const val = m[2] ?? m[3] ?? m[4] ?? "";
  verifyEnv[key] = val;
  matched += 1;
}

const required = [
  "NON_STAFF_E2E_EMAIL",
  "NON_STAFF_E2E_PASSWORD",
  "ADMIN_E2E_EMAIL",
  "ADMIN_E2E_PASSWORD",
];
const missing = required.filter((k) => !verifyEnv[k]);
if (missing.length) {
  console.error(
    `\n❌ provision script did not print exports for: ${missing.join(", ")}` +
      ` (parsed ${matched} export lines).`,
  );
  process.exit(3);
}

console.log(
  `\n▶ Step 2/2: running verify:data-access with provisioned env ` +
    `(${required.join(", ")})…\n`,
);

const ver = spawn(
  process.execPath,
  ["scripts/verify-user-admin-data-access.mjs"],
  { stdio: "inherit", env: verifyEnv },
);
ver.on("exit", (code) => process.exit(code ?? 1));
