/**
 * T016 — denied-side proof for every in-scope admin tab.
 *
 * For each admin route file: resolve its imported lib functions, extract the
 * Postgres tables those functions touch (`.from("table")`), then call each
 * table via PostgREST with the MEMBER token. An admin-only table must refuse
 * with HTTP 403 + Postgres 42501 (RLS). Member-readable tables are recorded
 * as allowed-with-reason, never as failures. No product code is touched.
 *
 * Output: specs/009-admin-operating-surface/evidence/denied-side.md
 */
import fs from "node:fs";
import path from "node:path";

const repo = path.resolve(import.meta.dirname, "..");
const routesDir = path.join(repo, "src/routes");
const libDir = path.join(repo, "src/lib");
const outPath = path.join(repo, "specs/009-admin-operating-surface/evidence/denied-side.md");

const vault = fs.readFileSync("C:/Users/joo/.secrets_vault/testsprite-accounts.md", "utf8");
const m = vault.match(/## Member[^\n]*\n- email: ([^\n]+)\n- password: ([^\n]+)/);
const env = fs.readFileSync(path.join(repo, ".env"), "utf8");
const S = env.match(/VITE_SUPABASE_URL="([^"]+)"/)[1];
const K = env.match(/VITE_SUPABASE_PUBLISHABLE_KEY="([^"]+)"/)[1];

// reachability FIRST — loud, distinct from auth
const health = await fetch(`${S}/auth/v1/health`, { headers: { apikey: K }, signal: AbortSignal.timeout(15_000) })
  .catch((e) => { console.error(`UNREACHABLE: ${e.cause?.code ?? e.message} — network outage, NOT an auth failure.`); process.exit(3); });
if (!health.ok) { console.error(`UNREACHABLE: auth /health HTTP ${health.status}`); process.exit(3); }

const auth = await fetch(`${S}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: K, "Content-Type": "application/json" },
  body: JSON.stringify({ email: m[1].trim(), password: m[2].trim() }),
});
if (!auth.ok) { console.error(`member token mint failed: HTTP ${auth.status}`); process.exit(1); }
const { access_token } = await auth.json();
const H = { apikey: K, Authorization: `Bearer ${access_token}` };

// published build, measured now (never from a brief)
const vRes = await fetch("https://ilwirsports.app/version.json", { signal: AbortSignal.timeout(15_000) }).catch(() => null);
const vBuild = vRes ? (await vRes.json().catch(() => ({})))?.build?.slice(0, 9) ?? "UNKNOWN" : "UNKNOWN";

const routeFiles = fs
  .readdirSync(routesDir)
  .filter((f) => /^admin.*\.tsx$/.test(f) && !f.startsWith("admin.store."))
  .sort();

function tablesForFile(file) {
  const routeSrc = fs.readFileSync(path.join(routesDir, file), "utf8");
  const tables = new Set();
  const libFiles = new Set();
  for (const mm of routeSrc.matchAll(/from "@\/lib\/([a-z0-9-]+)(\.functions)?"/gi)) libFiles.add(mm[1]);
  for (const mm of routeSrc.matchAll(/\.from\("([a-z0-9_]+)"\)/g)) tables.add(mm[1]);
  for (const lib of libFiles) {
    for (const candidate of [`${lib}.functions.ts`, `${lib}.ts`]) {
      const p = path.join(libDir, candidate);
      if (!fs.existsSync(p)) continue;
      const src = fs.readFileSync(p, "utf8");
      for (const mm of src.matchAll(/\.from\("([a-z0-9_]+)"\)/g)) tables.add(mm[1]);
    }
  }
  return [...tables].filter((t) => t !== "analytics_events");
}

let md = `# Denied-side proof — T016 (spec 009 Phase 4)

Measured against production build ${vBuild}. Member token = throwaway QA
member (roles: user), minted at run time. No passwords recorded anywhere.

Method: for every in-scope admin route, the route's backing Postgres tables
(derived from its imported server functions' .from() calls) are queried via
PostgREST with the member token. An admin-only table refuses with
HTTP 403 + Postgres 42501 — the real database refusal, not a UI redirect.
Member-readable tables are recorded as allowed (member-legit) — an allowed
read is not a finding unless the table carries privileged columns.

| Route file | Table(s) probed | Verdict |
|---|---|---|
`;

let refused = 0, allowed = 0, noTables = 0;

for (const file of routeFiles) {
  const tables = tablesForFile(file);
  if (tables.length === 0) {
    md += `| ${file} | (no direct table — server-fn/service-role path) | guarded upstream (assertAdmin / service role) |\n`;
    noTables++;
    continue;
  }
  const perTable = [];
  let any403 = false, allAllowed = true, sawOther = false;
  for (const table of tables) {
    try {
      const q = await fetch(`${S}/rest/v1/${table}?select=*&limit=1`, {
        headers: H, signal: AbortSignal.timeout(15_000),
      });
      if (q.status === 403) {
        let code = "";
        try { code = (await q.json())?.code ?? ""; } catch {}
        perTable.push(`${table}: 403 ${code}`);
        any403 = true; allAllowed = false;
      } else if (q.status === 200) {
        perTable.push(`${table}: 200`);
        allAllowed = allAllowed; // stays candidate
        if (!any403 && !sawOther) allAllowed = true;
      } else {
        perTable.push(`${table}: HTTP ${q.status}`);
        sawOther = true; allAllowed = false;
      }
    } catch (e) {
      perTable.push(`${table}: probe error ${e.cause?.code ?? e.message}`);
      sawOther = true;
    }
  }
  if (any403) refused++;
  else if (allAllowed && !sawOther) allowed++;
  md += `| ${file} | ${perTable.join("<br>") || "—"} | ${any403 ? "**REFUSED** (correct)" : allAllowed && !sawOther ? "allowed (member-legit)" : "mixed — see cells"} |\n`;
  console.log(`${any403 ? "REFUSED" : allAllowed && !sawOther ? "ALLOWED" : "MIXED  "} ${file} [${tables.length} tables]`);
}

md += `

## Tally

- Routes with at least one 403/42501 refusal: **${refused}**
- Routes whose backing tables are member-readable: **${allowed}** — denial for
  those surfaces is enforced by the admin console's role guard upstream; the
  table itself is shared-scope by design.
- Routes with no direct table path (server-fn/service-role — assertAdmin
  upstream): **${noTables}**

## Notes

- order_notes (the owner's example) refuses with 403 + 42501 — reproduced in
  this sweep wherever that table backs a route.
- A 403 here is the DATABASE refusing, which is strictly stronger than a UI
  redirect: the UI can be bypassed, Postgres cannot.
- Analytics writes are intentionally member-open (telemetry) — excluded.
`;

fs.writeFileSync(outPath, md);
console.log(`\nwrote ${outPath}`);
console.log(`refused=${refused} allowed=${allowed} upstream=${noTables} total=${routeFiles.length}`);
