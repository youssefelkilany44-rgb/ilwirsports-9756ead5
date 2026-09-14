#!/usr/bin/env node

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const root = resolve(process.cwd());
const runtimeDir = join(root, ".qa", "commerce-sql-runtime");
const pgliteEntry = join(
  runtimeDir,
  "node_modules",
  "@electric-sql",
  "pglite",
  "dist",
  "index.js",
);

if (existsSync(pgliteEntry)) {
  console.log("PASS commerce SQL runtime: PGlite 0.5.8 is available");
  process.exit(0);
}

mkdirSync(runtimeDir, { recursive: true });
writeFileSync(
  join(runtimeDir, "package.json"),
  `${JSON.stringify(
    {
      name: "ilwir-commerce-sql-runtime",
      private: true,
      dependencies: { "@electric-sql/pglite": "0.5.8" },
    },
    null,
    2,
  )}\n`,
);

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(
  npm,
  [
    "install",
    "--prefix",
    runtimeDir,
    "--no-save",
    "--package-lock=false",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
  ],
  { cwd: root, stdio: "inherit" },
);

if (result.status !== 0 || !existsSync(pgliteEntry)) {
  console.error(
    "FAIL commerce SQL runtime: could not install PGlite 0.5.8 in the ignored .qa harness",
  );
  process.exit(result.status ?? 1);
}

console.log("PASS commerce SQL runtime: installed PGlite 0.5.8 in ignored .qa harness");
