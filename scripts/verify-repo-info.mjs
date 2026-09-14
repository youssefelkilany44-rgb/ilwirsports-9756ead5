import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, "..");
const file = join(root, "src/generated/repo-info.ts");
const regen = join(scriptDir, "bump-version.mjs");

if (!existsSync(file)) {
  console.error("Missing generated module: @/generated/repo-info (src/generated/repo-info.ts)");
  try {
    execFileSync(process.execPath, [regen], { cwd: root, stdio: "inherit" });
  } catch {
    // The detailed failure is reported below.
  }
}

if (!existsSync(file)) {
  console.error("Unable to regenerate src/generated/repo-info.ts.");
  process.exit(1);
}

const source = readFileSync(file, "utf8");
const required = [
  "REPO_OWNER",
  "REPO_NAME",
  "BUILD_SHA",
  "BUILD_TIMESTAMP",
  "BUILD_BRANCH",
];
const missing = required.filter((symbol) =>
  !new RegExp("export const " + symbol + "\\b").test(source),
);

if (missing.length) {
  console.error(
    "Malformed src/generated/repo-info.ts; missing exports: " + missing.join(", "),
  );
  process.exit(1);
}

console.log("src/generated/repo-info.ts OK");
