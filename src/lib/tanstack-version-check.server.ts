// One-shot startup check: warns if @tanstack/router-core, start-server-core,
// and start-client-core minor versions disagree. A minor mismatch between
// these packages is the root cause of "Seroval Error (step: 3)" 500s on
// every server function — the payload format changed between minors.
//
// Server-only on purpose: this is the runtime where the failure manifests
// and where node_modules are reachable.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);

const PACKAGES = [
  "@tanstack/router-core",
  "@tanstack/start-server-core",
  "@tanstack/start-client-core",
  "@tanstack/react-router",
  "@tanstack/react-start",
] as const;

function readVersion(pkg: string): string | null {
  try {
    const pkgJsonPath = req.resolve(`${pkg}/package.json`);
    const json = JSON.parse(readFileSync(pkgJsonPath, "utf8")) as { version?: string };
    return json.version ?? null;
  } catch {
    return null;
  }
}

function minor(v: string | null): string | null {
  if (!v) return null;
  const m = v.match(/^(\d+)\.(\d+)\./);
  return m ? `${m[1]}.${m[2]}` : null;
}

let checked = false;

export function checkTanstackVersionsOnce(): void {
  if (checked) return;
  checked = true;
  try {
    const versions = Object.fromEntries(
      PACKAGES.map((p) => [p, readVersion(p)] as const),
    );
    const minors = new Set(
      PACKAGES.map((p) => minor(versions[p])).filter((m): m is string => !!m),
    );
    if (minors.size > 1) {
      // eslint-disable-next-line no-console
      console.warn(
        "[tanstack-version-check] minor-version mismatch detected across @tanstack/* packages — " +
          "this commonly breaks server-fn payload parsing (Seroval Error step 3). " +
          "Align by running: bun add @tanstack/react-router@latest @tanstack/react-start@latest @tanstack/router-plugin@latest",
        versions,
      );
    }
  } catch (err) {
    // never fatal
    // eslint-disable-next-line no-console
    console.warn("[tanstack-version-check] check failed", err);
  }
}

// Side-effect: run once on module load.
checkTanstackVersionsOnce();
