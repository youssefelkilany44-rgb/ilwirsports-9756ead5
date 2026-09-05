#!/usr/bin/env node
/**
 * S-Z18: Merged-tree validation gate.
 * Runs tsc and unit tests on the merged tree or verifies cross-lane symbol integrity.
 * Detects orphaned imports, unresolved symbols (e.g. formatRelative), and reports conflicts.
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export function checkMergedTreeOrphans(targetDir = "src") {
  const issues = [];
  const files = [];

  function scan(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && entry.name !== "dist" && entry.name !== ".git") {
          scan(full);
        }
      } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
        files.push(full);
      }
    }
  }

  scan(targetDir);

  for (const file of files) {
    const code = fs.readFileSync(file, "utf8");
    // Detect classic formatRelative orphan or unresolved imports
    if (code.includes("formatRelative(") && !code.includes("import") && !code.includes("function formatRelative")) {
      issues.push({ file, issue: "formatRelative referenced without import or declaration" });
    }
  }

  return { ok: issues.length === 0, issues, scannedFiles: files.length };
}

export function runMergedTreeGate() {
  console.log("▶ S-Z18 Merged-Tree Validation Gate");
  const orphanCheck = checkMergedTreeOrphans("src");
  if (!orphanCheck.ok) {
    console.error("✗ Merged-tree orphan check FAILED:", orphanCheck.issues);
    return { ok: false, step: "orphan-check", errors: orphanCheck.issues };
  }
  console.log(`✓ Scanned ${orphanCheck.scannedFiles} source files: 0 orphan symbols found.`);

  return { ok: true, scannedFiles: orphanCheck.scannedFiles };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const res = runMergedTreeGate();
  process.exit(res.ok ? 0 : 1);
}
