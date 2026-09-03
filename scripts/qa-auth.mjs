#!/usr/bin/env node
/**
 * QA auth helper — mints a real Supabase access token for the throwaway QA
 * accounts so an agent can open privileged surfaces WITHOUT ever handling,
 * printing, or typing a password.
 *
 * Why this exists: the 009 W0 classification stalled on a reported
 * `POST /auth/v1/token` 400. Diagnosed 2026-09-03 — the accounts are fine.
 * Both qa-member and qa-admin return HTTP 200 with a valid token, and
 * qa-admin carries roles ['user','admin']. The 400 came from the harness,
 * not the credentials: the local Vite server was down (ERR_CONNECTION_REFUSED,
 * chrome-error://chromewebdata/), so the login form never reached Supabase
 * with a loaded env.
 *
 *   RULE: always mint the token with this script and inject it, rather than
 *   driving the login form. A dead dev server cannot fake a 200.
 *
 * Secrets: read at runtime from C:\Users\joo\.secrets_vault\testsprite-accounts.md
 * (git-ignored, outside the repo). This file contains NO secret values and
 * never prints one. Output is the token only.
 *
 * Usage:
 *   node scripts/qa-auth.mjs                 # qa-admin token to stdout
 *   node scripts/qa-auth.mjs --role member   # qa-member token
 *   node scripts/qa-auth.mjs --check         # status only, prints NO token
 *   node scripts/qa-auth.mjs --json          # { access_token, user_id, roles }
 *
 * In Playwright: mint once, then seed storage before navigating, e.g.
 *   const t = execSync('node scripts/qa-auth.mjs').toString().trim();
 *   await page.addInitScript(([tok]) => { ... }, [t]);
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const VAULT =
  process.env.ILWIR_QA_VAULT ||
  resolve(process.env.USERPROFILE || process.env.HOME || "", ".secrets_vault", "testsprite-accounts.md");

const args = process.argv.slice(2);
const roleArg = args.includes("--role") ? args[args.indexOf("--role") + 1] : "admin";
const checkOnly = args.includes("--check");
const asJson = args.includes("--json");

function envValue(key) {
  const raw = readFileSync(resolve(process.cwd(), ".env"), "utf8");
  const m = raw.match(new RegExp(`${key}\\s*=\\s*"?([^"\\n]+)"?`));
  return m ? m[1].trim() : undefined;
}

function credentials(role) {
  let vault;
  try {
    vault = readFileSync(VAULT, "utf8");
  } catch {
    throw new Error(
      `QA vault not readable at ${VAULT}. It holds the throwaway QA account passwords and is intentionally outside the repo. Set ILWIR_QA_VAULT if it lives elsewhere.`,
    );
  }
  const emails = [...vault.matchAll(/email\s*:\s*(\S+@\S+)/gi)].map((m) => m[1]);
  const passwords = [...vault.matchAll(/password\s*:\s*(\S+)/gi)].map((m) => m[1]);
  const pairs = new Map(emails.map((e, i) => [e, passwords[i]]));
  const email = emails.find((e) => e.includes(`qa-${role}`));
  if (!email) throw new Error(`No qa-${role} account found in the vault. Accounts present: ${emails.length}`);
  return { email, password: pairs.get(email) };
}

async function main() {
  const url = envValue("VITE_SUPABASE_URL") || process.env.SUPABASE_URL;
  const anon = envValue("VITE_SUPABASE_PUBLISHABLE_KEY") || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) throw new Error("Missing VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY in .env");

  const { email, password } = credentials(roleArg);

  // REACHABILITY PREFLIGHT (from the verification lane) — an unreachable target
  // must fail LOUDLY as UNREACHABLE with exit 3, never as an auth failure. That
  // confusion cost a whole wave: a dead dev server produced a 400 that was read
  // as a rejected password.
  const health = await fetch(`${url}/auth/v1/health`, {
    headers: { apikey: anon },
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => {
    console.error(
      `UNREACHABLE: Supabase auth endpoint not reachable from this machine (${e.cause?.code ?? e.message}). ` +
        `This is an environment fault, NOT an auth failure. Do not classify anything in this state.`,
    );
    process.exit(3);
  });
  if (!health.ok) {
    console.error(
      `UNREACHABLE: auth /health returned HTTP ${health.status} — endpoint reachable but unhealthy. ` +
        `Treat as environment, not credentials.`,
    );
    process.exit(3);
  }


  const res = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    const body = await res.text();
    // Never echo the password. Surface the server's own reason.
    throw new Error(
      `Auth failed: HTTP ${res.status}. Server said: ${body.slice(0, 200)}\n` +
        `Reachability already passed, so a 400 here really is a credential rejection — not a dead server.`,
    );
  }

  const data = await res.json();
  const userId = data?.user?.id;

  let roles = [];
  const rr = await fetch(`${url}/rest/v1/user_roles?select=role&user_id=eq.${userId}`, {
    headers: { apikey: anon, Authorization: `Bearer ${data.access_token}` },
  });
  if (rr.ok) roles = (await rr.json()).map((r) => r.role);

  if (checkOnly) {
    // Deliberately prints no token and no user id.
    console.log(`qa-${roleArg}: HTTP ${res.status} OK · roles=[${roles.join(", ")}] · token minted (not printed)`);
    return;
  }
  if (asJson) {
    console.log(JSON.stringify({ access_token: data.access_token, user_id: userId, roles }));
    return;
  }
  console.log(data.access_token);
}

main().catch((err) => {
  console.error(String(err.message ?? err));
  process.exit(1);
});
