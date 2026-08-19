import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";

const SCRIPT = "scripts/validate-snapshot-names.mjs";
let ROOT: string;

function seed(files: string[]) {
  for (const f of files) {
    const full = join(ROOT, f);
    // Use path.dirname (cross-platform) — lastIndexOf("/") returns -1 on
    // Windows where join() emits "\\", yielding mkdir('') → ENOENT.
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, "png");
  }
}

function run() {
  return spawnSync("node", [SCRIPT], {
    encoding: "utf8",
    env: { ...process.env, E2E_SNAPSHOT_ROOT: ROOT },
  });
}

beforeEach(() => {
  ROOT = join(tmpdir(), `snap-validate-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(ROOT, { recursive: true });
});
afterEach(() => rmSync(ROOT, { recursive: true, force: true }));

describe("validate-snapshot-names.mjs", () => {
  it("exits 2 when nothing scanned", () => {
    const r = run();
    expect(r.status).toBe(2);
  });

  it("accepts canonical per-engine slow-network baselines", () => {
    seed([
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-chromium.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-firefox.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-webkit.png",
    ]);
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/chromium=1/);
    expect(r.stdout).toMatch(/firefox=1/);
    expect(r.stdout).toMatch(/webkit=1/);
  });

  it("accepts -linux/-darwin/-win32 OS suffixes", () => {
    seed([
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-chromium-linux.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-firefox-darwin.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-webkit-win32.png",
    ]);
    expect(run().status).toBe(0);
  });

  it("fails when an engine baseline is missing", () => {
    seed([
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-chromium.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-firefox.png",
    ]);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/missing baseline.*webkit/);
  });

  it("rejects an unknown engine suffix", () => {
    seed([
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-chromium.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-firefox.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-webkit.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-safari.png",
    ]);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/safari\.png.*does not match/);
  });

  it("rejects auth-boot baselines missing the slow-network slug", () => {
    seed([
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-chromium.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-firefox.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-webkit.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-fast-chromium.png",
    ]);
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/auth-boot-fast-chromium\.png/);
  });

  it("ignores unrelated snapshots that don't mention slow or auth-boot", () => {
    seed([
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-chromium.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-firefox.png",
      "auth-boot-failure.spec.ts-snapshots/auth-boot-slow-network-webkit.png",
      "venue-picker.spec.ts-snapshots/featured-rail.png",
    ]);
    expect(run().status).toBe(0);
  });
});
