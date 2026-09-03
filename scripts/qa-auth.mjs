#!/usr/bin/env node
/**
 * qa-auth â€” mint a Supabase access token for the owner-provisioned throwaway
 * QA accounts (member/admin). Secrets stay in the vault; tokens go to stdout
 * ONLY with --json, never to files.
 *
 * REACHABILITY FIRST (owner directive): if the target is unreachable, this
 * fails LOUDLY as UNREACHABLE â€” never as an auth failure. That confusion
 * cost a whole wave.
 *
 *   node scripts/qa-auth.mjs --json    # { access_token, user_id, roles } to stdout
 *   node scripts/qa-auth.mjs --check   # status lines only, no token printed
 *   node scripts/qa-auth.mjs --json --admin   # admin account (default: member)
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const args = new Set(process.argv.slice(2));
const wantJson = args.has("--json");
const asAdmin = args.has("--admin");

const envFile = fs.readFileSync(path.join(repo, ".env"), "utf8");
const SUPABASE_URL = envFile.match(/VITE_SUPABASE_URL="([^"]+)"/)?.[1];
const SUPABASE_KEY = envFile.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)?.[1];
if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error("FATAL: .env is missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY");
  process.exit(2);
}

const vault = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const section = asAdmin ? "## Admin" : "## Member";
const m = vault.match(new RegExp(`${section.replace(" ", "\\s+")}[^\\n]*\\n- email: ([^\\n]+)\\n- password: ([^\\n]+)`));
if (!m) { console.error(`FATAL: ${section} credentials not found in vault`); process.exit(2); }
const email = m[1].trim();
const password = m[2].trim();

const fail = (code, msg) => {
  console.error(`UNREACHABLE: ${msg}`);
  process.exit(code);
};

// â”€â”€ 1. REACHABILITY PREFLIGHT (loud, distinct from auth) â”€â”€
const health = await fetch(`${SUPABASE_URL}/auth/v1/health`, {
  headers: { apikey: SUPABASE_KEY },
  signal: AbortSignal.timeout(15_000),
}).catch((e) => {
  fail(3, `Supabase auth endpoint unreachable from this machine (${e.cause?.code ?? e.message}). Network/CDN outage â€” NOT an auth failure. Do not classify anything in this state.`);
});
if (!health.ok) fail(3, `auth /health returned HTTP ${health.status} â€” endpoint reachable but unhealthy; treat as environment, not credentials.`);

// â”€â”€ 2. Mint â”€â”€
const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
  signal: AbortSignal.timeout(20_000),
}).catch((e) => fail(3, `token endpoint unreachable (${e.cause?.code ?? e.message})`));

const body = await res.json().catch(() => ({}));
if (!res.ok || !body.access_token) {
  console.error(`AUTH FAILED: HTTP ${res.status} error=${JSON.stringify(body.error ?? null)} msg=${JSON.stringify(body.msg ?? body.message ?? null)}`);
  process.exit(1);
}

// â”€â”€ 3. Roles: read user_roles via PostgREST with the minted token â”€â”€
let roles = [];
const rolesRes = await fetch(`${SUPABASE_URL}/rest/v1/user_roles?user_id=eq.${body.user.id}&select=role`, {
  headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${body.access_token}` },
  signal: AbortSignal.timeout(15_000),
}).catch(() => null);
if (rolesRes && rolesRes.ok) roles = (await rolesRes.json()).map((r) => r.role);

if (wantJson) {
  console.log(JSON.stringify({ access_token: body.access_token, user_id: body.user.id, roles, email }));
} else {
  console.log(`account: ${asAdmin ? "admin" : "member"} (${email})`);
  console.log(`status: 200 OK | user_id: ${body.user.id} | roles: [${roles.join(",") || "none"}]`);
  console.log("token: (not printed â€” use --json)");
}
