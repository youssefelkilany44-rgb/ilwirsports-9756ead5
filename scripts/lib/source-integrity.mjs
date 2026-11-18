/**
 * R207: a deterministic source-tree snapshot independent of git metadata.
 *
 * This is NOT a Git commit, deployment ID, or built-asset digest. It covers
 * runtime source + pinned build inputs at version-stamp time and can be
 * compared with the exact same calculation on a reviewed checkout.
 *
 * Deliberately omit generated repo info and route tree (which may be rewritten
 * by the build) as well as unit tests and stories. An input failure does not
 * emit a partial digest that could be misinterpreted as complete.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

export const SOURCE_DIGEST_SCHEME = "ilwir-runtime-source-v1";
const ROOT_INPUTS = ["package.json", "bun.lock", "vite.config.ts", "wrangler.jsonc", "tsconfig.json", "scripts/bump-version.mjs", "scripts/lib/source-integrity.mjs"];
const EXCLUDED_DIRS = new Set(["generated", "test", "tests", "__tests__", "__snapshots__", ".storybook", "node_modules", "dist"]);
const EXCLUDED_FILES = /(?:^routeTree\.gen\.|\.(?:test|spec|stories)\.[cm]?[jt]sx?$)/i;

function collect(dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const file = join(dir, entry.name);
    if (entry.isSymbolicLink()) throw new Error("symlink_in_source");
    if (entry.isDirectory()) collect(file, files);
    else if (entry.isFile() && !EXCLUDED_FILES.test(entry.name)) files.push(file);
  }
}

/**
 * Return status=unverifiable rather than a hash of an incomplete checkout.
 * Never put the runtime source contents, credentials, or absolute paths into
 * public/version.json. Hashing a source tree is not proof that an edge node
 * serves the corresponding deployed JS; check the provider deployment header
 * and actual browser behavior separately.
 */
export function computeRuntimeSourceDigest(root) {
  try {
    if (!existsSync(join(root, "src")) || ROOT_INPUTS.some((x) => !existsSync(join(root, x)))) {
      return { status: "unverifiable", scheme: SOURCE_DIGEST_SCHEME, algorithm: "sha256", digest: null, files: 0 };
    }
    const files = ROOT_INPUTS.map((x) => join(root, x));
    collect(join(root, "src"), files);
    if (files.length < ROOT_INPUTS.length + 1) throw new Error("runtime_source_missing");
    files.sort((a, b) => {
      const left = relative(root, a).split(sep).join("/");
      const right = relative(root, b).split(sep).join("/");
      return left < right ? -1 : left > right ? 1 : 0;
    });
    const hash = createHash("sha256");
    hash.update(SOURCE_DIGEST_SCHEME + "\0");
    for (const file of files) {
      const path = relative(root, file).split(sep).join("/");
      const bytes = readFileSync(file);
      hash.update(path + "\0" + bytes.length + "\0", "utf8");
      hash.update(bytes);
      hash.update("\0");
    }
    return { status: "complete", scheme: SOURCE_DIGEST_SCHEME, algorithm: "sha256", digest: hash.digest("hex"), files: files.length };
  } catch {
    return { status: "unverifiable", scheme: SOURCE_DIGEST_SCHEME, algorithm: "sha256", digest: null, files: 0 };
  }
}
