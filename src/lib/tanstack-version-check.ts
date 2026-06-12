// One-shot startup check: warns if @tanstack/router-core, start-server-core,
// and start-client-core minor versions disagree. A minor mismatch between
// these packages is the root cause of "Seroval Error (step: 3)" 500s on
// every server function — the payload format changed between minors.
//
// Versions are inlined at build time via Vite's JSON imports so this works
// on every runtime (Node dev, Cloudflare worker, browser) without needing
// node:fs.
import routerCorePkg from "@tanstack/router-core/package.json";
import startServerCorePkg from "@tanstack/start-server-core/package.json";
import startClientCorePkg from "@tanstack/start-client-core/package.json";
import reactRouterPkg from "@tanstack/react-router/package.json";
import reactStartPkg from "@tanstack/react-start/package.json";

export const tanstackVersions: Record<string, string> = {
  "@tanstack/router-core": routerCorePkg.version,
  "@tanstack/start-server-core": startServerCorePkg.version,
  "@tanstack/start-client-core": startClientCorePkg.version,
  "@tanstack/react-router": reactRouterPkg.version,
  "@tanstack/react-start": reactStartPkg.version,
};
const versions = tanstackVersions;

export type TanstackRuntimePreflight = {
  ok: boolean;
  expectedVersion: string;
  versions: Record<string, string>;
  mismatches: Array<{ name: string; version: string; expected: string }>;
  message: string;
};

export function getTanstackRuntimePreflight(): TanstackRuntimePreflight {
  const expectedVersion = reactStartPkg.version;
  const mismatches = Object.entries(versions)
    .filter(([, version]) => version !== expectedVersion)
    .map(([name, version]) => ({ name, version, expected: expectedVersion }));
  return {
    ok: mismatches.length === 0,
    expectedVersion,
    versions,
    mismatches,
    message: mismatches.length === 0
      ? `TanStack runtime packages are aligned at ${expectedVersion}.`
      : `TanStack runtime package mismatch: expected every critical runtime package to match @tanstack/react-start ${expectedVersion}.`,
  };
}

export function getTanstackMinorMismatch(): string[] | null {
  const minors = new Set(
    Object.values(versions).map(minor).filter((m): m is string => !!m),
  );
  return minors.size > 1 ? Array.from(minors) : null;
}

function minor(v: string): string | null {
  const m = v.match(/^(\d+)\.(\d+)\./);
  return m ? `${m[1]}.${m[2]}` : null;
}

let checked = false;

export function checkTanstackVersionsOnce(): void {
  if (checked) return;
  checked = true;
  try {
    const minors = new Set(
      Object.values(versions)
        .map(minor)
        .filter((m): m is string => !!m),
    );
    if (minors.size > 1) {
      // eslint-disable-next-line no-console
      console.warn(
        "[tanstack-version-check] minor-version mismatch across @tanstack/* packages — " +
          "this commonly breaks server-fn payload parsing (Seroval Error step 3). " +
          "Fix: bun add @tanstack/react-router@latest @tanstack/react-start@latest @tanstack/router-plugin@latest",
        versions,
      );
    }
    const preflight = getTanstackRuntimePreflight();
    if (!preflight.ok) {
      // eslint-disable-next-line no-console
      console.error("[tanstack-version-check] runtime preflight failed", preflight);
    }
  } catch {
    /* never fatal */
  }
}

// Side-effect: run once on module load.
checkTanstackVersionsOnce();
