#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const commands = [
  ["scripts/setup-commerce-sql-runtime.mjs"],
  ["scripts/verify-public-catalogue-boundary.mjs"],
  ["scripts/verify-public-read-repair.mjs"],
  ["scripts/verify-commerce-migrations.mjs", "--release-precheck"],
];

for (const args of commands) {
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log("PASS commerce release precheck: all disposable SQL proofs completed");
