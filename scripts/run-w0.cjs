/**
 * W0 runner — injects the owner-provisioned throwaway ADMIN credentials from
 * the local secrets vault. Secrets at runtime only; never printed, never
 * committed. Usage: node scripts/run-w0.cjs [extra playwright args...]
 */
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const repo = path.resolve(__dirname, "..");
const vault = "C:/Users/joo/.secrets_vault/testsprite-accounts.md";
const v = fs.readFileSync(vault, "utf8");
const m = v.match(/## Admin[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
if (!m) { console.error("admin creds not found in vault"); process.exit(1); }
const envFile = fs.readFileSync(path.join(repo, ".env"), "utf8");

let status = 0;
try {
  const child = execFileSync(
    "npx",
    ["playwright", "test", "--timeout=120000", ...process.argv.slice(2)],
    {
      cwd: repo,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: {
        ...process.env,
        PLAYWRIGHT_BASE_URL: process.env.PLAYWRIGHT_BASE_URL ?? "https://ilwirsports.app",
        VITE_SUPABASE_URL: envFile.match(/VITE_SUPABASE_URL="([^"]+)"/)?.[1],
        VITE_SUPABASE_PUBLISHABLE_KEY: envFile.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)?.[1],
        ADMIN_E2E_EMAIL: m[1].trim(),
        ADMIN_E2E_PASSWORD: m[2].trim(),
      },
    },
  );
  status = child.status ?? 0;
} catch (e) {
  status = e.status ?? 1;
}
process.exitCode = status;
