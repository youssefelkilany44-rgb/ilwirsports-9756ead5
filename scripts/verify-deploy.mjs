#!/usr/bin/env node
/**
 * Deploy proof + version parity (T243 S-Y11).
 *
 * A push is not a deploy. This script answers two questions with the network,
 * not with a report:
 *
 *   1. Is the new code actually serving? `/teams` exists only on the branch that
 *      was just merged, so a 200 there proves the build picked up the commit.
 *   2. What SHA is production running, and is it the one we pushed?
 *
 * The negative control is mandatory: a 200 on the root proves only that
 * *something* is serving. A nonsense path must 404, or the 200s mean nothing.
 *
 * Usage:
 *   node scripts/verify-deploy.mjs                     # one probe, then exit
 *   node scripts/verify-deploy.mjs --wait 900          # poll up to 15 min
 */
const BASE = process.env.DEPLOY_BASE ?? "https://ilwirsports.app";
const EXPECTED_SHA = process.env.EXPECTED_SHA ?? null;
const WAIT_S = Number(
  (process.argv.includes("--wait") ? process.argv[process.argv.indexOf("--wait") + 1] : "0") || 0,
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function probe(path, { follow = true } = {}) {
  const url = `${BASE}${path}`;
  const started = Date.now();
  try {
    const res = await fetch(url, { redirect: follow ? "follow" : "manual", cache: "no-store" });
    const body = await res.text();
    return { path, status: res.status, ms: Date.now() - started, bytes: body.length, body };
  } catch (e) {
    return { path, status: 0, ms: Date.now() - started, bytes: 0, error: String(e?.message ?? e) };
  }
}

/** version.json may not exist on every build; absence is reported, not assumed. */
async function readVersion() {
  for (const path of ["/version.json", "/build-info.json", "/api/public/version"]) {
    const r = await probe(path);
    if (r.status === 200 && r.bytes > 0) {
      try {
        return { path, ...JSON.parse(r.body) };
      } catch {
        return { path, raw: r.body.slice(0, 200) };
      }
    }
  }
  return null;
}

async function once() {
  // The negative control runs FIRST, so a later 200 cannot be explained by a
  // catch-all handler that answers everything with 200.
  const control = await probe(`/__negative_control_${Date.now().toString(36)}`);
  const teams = await probe("/teams");
  const root = await probe("/");
  const version = await readVersion();

  const controlOk = control.status === 404;
  const teamsOk = teams.status === 200;
  const sha = version?.commit ?? version?.sha ?? version?.gitSha ?? version?.version ?? null;
  const shaOk = EXPECTED_SHA && sha ? String(sha).startsWith(EXPECTED_SHA.slice(0, 7)) : null;

  return { control, teams, root, version, controlOk, teamsOk, sha, shaOk };
}

function report(r) {
  const line = (label, ok, detail) =>
    console.log(`${ok === null ? "?  " : ok ? "ok " : "BAD"} ${label}${detail ? ` — ${detail}` : ""}`);

  line("negative control is 404", r.controlOk, `${r.control.path} → ${r.control.status}`);
  line("/teams is 200", r.teamsOk, `${r.teams.status} in ${r.teams.ms}ms, ${r.teams.bytes} bytes`);
  line("root is 200", r.root.status === 200, `${r.root.status} in ${r.root.ms}ms`);
  if (r.version) {
    console.log(`    version source: ${r.version.path}`);
    console.log(`    reported: ${JSON.stringify(r.version).slice(0, 300)}`);
  } else {
    console.log("    version: no version.json / build-info.json / version endpoint answered 200");
  }
  if (r.shaOk !== null) line(`version matches ${EXPECTED_SHA.slice(0, 7)}`, r.shaOk, String(r.sha));
  console.log(
    r.controlOk && r.teamsOk
      ? "\nDEPLOYED — the new route serves and the origin is not a catch-all."
      : "\nNOT DEPLOYED YET — the push landed but this origin is still the old build.",
  );
}

const deadline = Date.now() + WAIT_S * 1000;
let last;
for (;;) {
  last = await once();
  if (last.controlOk && last.teamsOk) break;
  if (Date.now() >= deadline) break;
  console.log(
    `… waiting: control=${last.control.status} teams=${last.teams.status} (${Math.round(
      (deadline - Date.now()) / 1000,
    )}s left)`,
  );
  await sleep(20000);
}
report(last);
process.exitCode = last.controlOk && last.teamsOk ? 0 : 1;
