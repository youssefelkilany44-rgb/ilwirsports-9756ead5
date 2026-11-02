#!/usr/bin/env node
// Two-connection proof on an explicitly enabled, disposable local PostgreSQL.
// This creates and drops only a uniquely named synthetic QA database.
const { spawn, spawnSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

const psql = process.env.ILWIR_QA_PSQL;
const port = process.env.ILWIR_QA_PG_PORT;
if (process.env.ILWIR_DISPOSABLE_PG !== "1" || !psql || !/^\d{1,5}$/.test(port || "")) {
  throw new Error("Set ILWIR_DISPOSABLE_PG=1, ILWIR_QA_PSQL, and ILWIR_QA_PG_PORT for a disposable local cluster.");
}
const db = `ilwir_028_qa_key_${randomBytes(6).toString("hex")}`;
const base = ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", port, "-U", "postgres"];
const env = { ...process.env, PGPASSWORD: "", PGPASSFILE: "", PGHOST: "127.0.0.1" };
const run = (database, sql) => {
  const result = spawnSync(psql, [...base, "-d", database, "-c", sql], { encoding: "utf8", env, timeout: 15000 });
  if (result.status !== 0) throw new Error(`psql failed: ${(result.stderr || result.error?.message || "unknown").trim()}`);
  return result.stdout.trim();
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function openClient(app) {
  const child = spawn(psql, [...base, "-d", db], { env: { ...env, PGAPPNAME: app }, stdio: ["pipe", "pipe", "pipe"] });
  let output = "", error = "", exited = false;
  child.stdout.setEncoding("utf8").on("data", (s) => { output += s; });
  child.stderr.setEncoding("utf8").on("data", (s) => { error += s; });
  const done = new Promise((resolve) => child.on("close", (code) => { exited = true; resolve(code); }));
  return { child, done, state: () => ({ output, error, exited }) };
}
async function marker(client, expected) {
  for (let i = 0; i < 200; i++) {
    const state = client.state();
    if (state.output.split(/\r?\n/).includes(expected)) return;
    if (state.exited) throw new Error(`client exited before ${expected}: ${state.error.trim()}`);
    await pause(25);
  }
  throw new Error(`client timed out waiting for ${expected}`);
}

(async () => {
  let created = false, first, second;
  try {
    const dataDir = run("postgres", "SHOW data_directory").replaceAll("\\", "/").toLowerCase();
    if (!dataDir.includes("/qa-tools/pg17/data")) throw new Error("Refusing a cluster outside qa-tools/pg17/data.");
    run("postgres", `CREATE DATABASE ${db}`);
    created = true;
    const migration = readFileSync(path.join(__dirname, "../supabase/migrations/20261101094000_product_license_codes.sql"), "utf8");
    const start = migration.indexOf("CREATE OR REPLACE FUNCTION public._license_codes_encryption_key()");
    const end = migration.indexOf("$$;", start);
    if (start < 0 || end < 0) throw new Error("License key helper not found in migration.");
    const helper = migration.slice(start, end + 3);
    run(db, `CREATE SCHEMA extensions; CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
      CREATE SCHEMA vault;
      CREATE TABLE vault.secrets(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text UNIQUE,decrypted_secret text);
      CREATE VIEW vault.decrypted_secrets AS SELECT name,decrypted_secret FROM vault.secrets;
      CREATE FUNCTION vault.create_secret(v text,n text,d text) RETURNS uuid LANGUAGE plpgsql AS $$
      DECLARE r uuid; BEGIN INSERT INTO vault.secrets(name,decrypted_secret) VALUES(n,v) RETURNING id INTO r; RETURN r; END $$;
      ${helper}`);
    first = openClient(`${db}_a`);
    first.child.stdin.write("BEGIN; SELECT md5(public._license_codes_encryption_key());\n\\echo A_CREATED\n");
    await marker(first, "A_CREATED");
    second = openClient(`${db}_b`);
    second.child.stdin.write("BEGIN; SELECT md5(public._license_codes_encryption_key());\n\\echo B_CREATED\n");
    let blocked = false;
    for (let i = 0; i < 100; i++) {
      const state = run(db, `SELECT count(*) FROM pg_stat_activity WHERE application_name='${db}_b' AND wait_event_type='Lock'`);
      if (state === "1") { blocked = true; break; }
      if (second.state().exited) break;
      await pause(40);
    }
    if (!blocked) throw new Error("Second connection did not wait on the first transaction.");
    first.child.stdin.write("COMMIT;\n\\q\n");
    if (await first.done !== 0) throw new Error(`First connection failed: ${first.state().error.trim()}`);
    await marker(second, "B_CREATED");
    second.child.stdin.write("COMMIT;\n\\q\n");
    if (await second.done !== 0) throw new Error(`Second connection failed: ${second.state().error.trim()}`);
    const fingerprints = [first, second].map((client) =>
      client.state().output.split(/\r?\n/).find((line) => /^[0-9a-f]{32}$/.test(line)),
    );
    if (!fingerprints[0] || fingerprints[0] !== fingerprints[1]) {
      throw new Error("Concurrent initializers did not use the same synthetic key.");
    }
    if (run(db, "SELECT count(*) FROM vault.secrets WHERE name='product_license_codes_key'") !== "1") {
      throw new Error("Concurrent initialization did not converge on one synthetic key.");
    }
    console.log("PASS: two independent connections overlapped; both succeeded with one synthetic Vault key.");
  } finally {
    for (const client of [first, second]) if (client && !client.state().exited) client.child.kill();
    if (created) run("postgres", `DROP DATABASE ${db} WITH (FORCE)`);
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
