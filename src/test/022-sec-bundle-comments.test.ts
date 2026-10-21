/**
 * 022 / lane SEC / T042 — internal security notes must not ship to the browser (PD D10-F4).
 *
 * Source comments and operator-facing strings in client code are compiled into
 * `assets/index-*.js`. Phase D found the shipped bundle describing exactly which
 * RPCs had their EXECUTE revoked, what `session_arena_finalization_audit` stores,
 * and how each moderation path is hardened — a map of the work, handed to an
 * attacker. It is not a secret, but it is reconnaissance.
 *
 * The notes stay in the repository (migrations and .server files), never in a
 * module the browser downloads.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** Phrases that describe the hardening itself. */
const LEAKS = [
  /revoked from PUBLIC/i,
  /service_role EXECUTE revoked/i,
  /EXECUTE granted only to authenticated/i,
  /search_path='', fully qualified/i,
];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (["test", "__snapshots__", "node_modules"].includes(entry)) continue;
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

/** Client modules: everything the bundler can pull into the browser graph. */
function isClientModule(path: string): boolean {
  if (path.includes(".server.")) return false; // server-only, never bundled
  if (path.startsWith(join("src", "routes", "api"))) return false; // route handlers
  return true;
}

const files = walk("src").map((p) => p.replace(/\\/g, "/")).filter(isClientModule);

describe("no hardening map in client code", () => {
  it("scans a plausible number of client modules", () => {
    // Negative control: an empty walk would make every assertion below vacuous.
    expect(files.length).toBeGreaterThan(200);
  });

  it.each(LEAKS.map((re) => [String(re), re] as const))("no client module matches %s", (_label, re) => {
    const offenders = files.filter((file) => re.test(readFileSync(file, "utf8")));
    expect(offenders, `these files describe the hardening and are browser-reachable:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("keeps the operational note the admin actually needs", () => {
    const registry = readFileSync("src/lib/admin-operations-registry.ts", "utf8");
    // The registry is an admin guide: the behaviour stays, the RPC grant map goes.
    expect(registry).toMatch(/server-only writer|atomic, locked|actor derived from auth\.uid\(\)/);
  });
});
