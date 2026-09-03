/**
 * A3 verification runner — injects the owner-provisioned throwaway QA
 * credentials from the local secrets vault into the Playwright process env.
 * Secrets are read at RUNTIME only; this file contains paths, never values.
 *
 * Usage:
 *   node scripts/run-a3.cjs <playwright-args...>
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "..");
const vault = "C:/Users/joo/.secrets_vault/testsprite-accounts.md";

// Supabase anon key from the repo .env (public-by-design, already committed).
const envFile = fs.readFileSync(path.join(repo, ".env"), "utf8");
const key = envFile.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)?.[1];
const url = envFile.match(/VITE_SUPABASE_URL="([^"]+)"/)?.[1];

// QA creds from the owner's vault (member line).
const v = fs.readFileSync(vault, "utf8");
const m = v.match(/## Member[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
if (!m) {
  console.error("QA member credentials not found in vault — aborting.");
  process.exit(1);
}

const args = process.argv.slice(2);
const isProd = (process.env.PLAYWRIGHT_BASE_URL ?? "").includes("ilwirsports.app");
const base = process.env.PLAYWRIGHT_BASE_URL ?? "https://ilwirsports.app";

let status = 0;
try {
  const child = execFileSync(
    "npx",
    ["playwright", "test", "--timeout=90000", ...args],
    {
      cwd: repo,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        PLAYWRIGHT_BASE_URL: base,
        VITE_SUPABASE_URL: url,
        VITE_SUPABASE_PUBLISHABLE_KEY: key,
      QA_MEMBER_EMAIL: m[1].trim(),
      QA_MEMBER_PASSWORD: m[2].trim(),
      SEVEN_TABS_NAV_BUDGET_MS: isProd ? "12000" : "5000",
      // Playwright cleans test-results/ at run start — artifacts must live
      // outside it or each spec run deletes the previous spec's evidence.
      SWEEP_ARTIFACT_DIR: path.join(repo, "evidence-a3", "raw", "sweep"),
      VISUAL_ARTIFACT_DIR: path.join(repo, "evidence-a3", "raw", "visual"),
      },
    },
  );
  status = child.status ?? 0;
} catch (e) {
  // execFileSync throws on non-zero exit; the test output above is the truth.
  status = e.status ?? 1;
}
process.exitCode = status;
