import { describe, expect, it, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { computeRuntimeSourceDigest, SOURCE_DIGEST_SCHEME } from "../../scripts/lib/source-integrity.mjs";

const fixtureDirs: string[] = [];
const required = ["package.json", "bun.lock", "vite.config.ts", "wrangler.jsonc", "tsconfig.json", "scripts/bump-version.mjs", "scripts/lib/source-integrity.mjs"];
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "ilwir-r207-"));
  fixtureDirs.push(root);
  mkdirSync(join(root, "src", "routes"), { recursive: true });
  mkdirSync(join(root, "src", "generated"), { recursive: true });
  mkdirSync(join(root, "src", "test"), { recursive: true });
  mkdirSync(join(root, "scripts", "lib"), { recursive: true });
  for (const name of required) writeFileSync(join(root, name), name + "\n");
  writeFileSync(join(root, "src", "routes", "index.tsx"), "export const data = 1;\n");
  return root;
}
afterEach(() => {
  for (const root of fixtureDirs.splice(0)) rmSync(root, { recursive: true, force: true });
});
describe("R207 independent source-tree integrity", () => {
  it("completes with a 64-hex digest and stable input count", () => {
    const root = fixture();
    const one = computeRuntimeSourceDigest(root);
    const two = computeRuntimeSourceDigest(root);
    expect(one).toEqual(two);
    expect(one).toMatchObject({ status: "complete", scheme: SOURCE_DIGEST_SCHEME, algorithm: "sha256", files: 8 });
    expect(one.digest).toMatch(/^[a-f0-9]{64}$/);
  });
  it("changes when actual runtime source or pinned configuration changes", () => {
    const root = fixture();
    const before = computeRuntimeSourceDigest(root).digest;
    writeFileSync(join(root, "src", "routes", "index.tsx"), "export const data = 2;\n");
    const updated = computeRuntimeSourceDigest(root).digest;
    expect(updated).not.toEqual(before);
    writeFileSync(join(root, "bun.lock"), "new dependency lock\n");
    expect(computeRuntimeSourceDigest(root).digest).not.toEqual(updated);
  });
  it("does not drift when generated repo-info, route tree, or test files change", () => {
    const root = fixture();
    const before = computeRuntimeSourceDigest(root).digest;
    writeFileSync(join(root, "src", "generated", "repo-info.ts"), "export const BUILD_SHA = 'unknown';\n");
    writeFileSync(join(root, "src", "routeTree.gen.ts"), "runtime plugin generated\n");
    writeFileSync(join(root, "src", "test", "build.test.ts"), "test-only\n");
    writeFileSync(join(root, "src", "routes", "page.stories.tsx"), "story-only\n");
    expect(computeRuntimeSourceDigest(root).digest).toEqual(before);
  });
  it("fails closed rather than hash a partial checkout", () => {
    const root = fixture();
    rmSync(join(root, "bun.lock"));
    expect(computeRuntimeSourceDigest(root)).toMatchObject({ status: "unverifiable", digest: null, files: 0 });
  });
  it("the real version emitter supplies a digest without changing SHA semantics", () => {
    const root = mkdtempSync(join(tmpdir(), "ilwir-r207-output-"));
    fixtureDirs.push(root);
    const env = { ...process.env, BUMP_VERSION_OUT_ROOT: root };
    execFileSync(process.execPath, ["scripts/bump-version.mjs"], { env, stdio: "pipe" });
    const version = JSON.parse(readFileSync(join(root, "public", "version.json"), "utf8"));
    expect(version.source_integrity).toMatchObject({ scheme: SOURCE_DIGEST_SCHEME, status: "complete", algorithm: "sha256" });
    expect(version.source_integrity.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(version.source_integrity).toEqual(computeRuntimeSourceDigest(process.cwd()));
    expect(["git", "env", "unknown"]).toContain(version.build_source);
  });
  it("a real gitless builder reports an unknown commit but complete source integrity", () => {
    const root = fixture(); // scratch directory outside the actual Git repository
    writeFileSync(join(root, "scripts", "bump-version.mjs"), readFileSync("scripts/bump-version.mjs"));
    writeFileSync(join(root, "scripts", "lib", "source-integrity.mjs"), readFileSync("scripts/lib/source-integrity.mjs"));
    const expected = computeRuntimeSourceDigest(root);
    execFileSync(process.execPath, [join(root, "scripts", "bump-version.mjs")], {
      cwd: root,
      env: {
        ...process.env,
        GITHUB_SHA: "", CF_PAGES_COMMIT_SHA: "", VERCEL_GIT_COMMIT_SHA: "", COMMIT_REF: "",
        GITHUB_REF_NAME: "", BUMP_VERSION_OUT_ROOT: root,
      },
      stdio: "pipe",
    });
    const stamp = JSON.parse(readFileSync(join(root, "public", "version.json"), "utf8"));
    expect(stamp.build).toBe("unknown");
    expect(stamp.build_source).toBe("unknown");
    expect(stamp.source_integrity).toEqual(expected);
    expect(stamp.source_integrity.status).toBe("complete");
  }, 25_000);
});
