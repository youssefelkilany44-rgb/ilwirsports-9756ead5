// Standalone TanStack route-tree regeneration.
//
// Uses the SAME router-generator the TanStack Start vite plugin uses (the copy nested
// under @tanstack/start-plugin-core, not the stale top-level one) so that new route files
// are typed in `src/routeTree.gen.ts` without booting the dev server. The Start plugin
// appends a `declare module '@tanstack/react-start'` Register block after generation;
// this script preserves that trailer so a run on an unchanged tree is a byte-for-byte no-op.
//
// Usage:
//   node scripts/regen-route-tree.mjs .            regenerate src/routeTree.gen.ts in place
//   node scripts/regen-route-tree.mjs . --check    exit 1 (and restore) if the tree is stale
import { pathToFileURL } from "node:url";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] || ".");
const check = process.argv.includes("--check");

const generatorEntry = path.join(
  root,
  "node_modules/@tanstack/start-plugin-core/node_modules/@tanstack/router-generator/dist/esm/index.js",
);
const fallbackEntry = path.join(
  root,
  "node_modules/@tanstack/router-generator/dist/esm/index.js",
);
const entry = fs.existsSync(generatorEntry) ? generatorEntry : fallbackEntry;
const gen = await import(pathToFileURL(entry).href);

const target = path.join(root, "src/routeTree.gen.ts");
const before = fs.readFileSync(target, "utf8");

const config = gen.getConfig(
  {
    routesDirectory: path.join(root, "src/routes"),
    generatedRouteTree: target,
    target: "react",
    disableLogging: true,
  },
  root,
);
await new gen.Generator({ config, root }).run();

const marker = "._addFileTypes<FileRouteTypes>()";
let after = fs.readFileSync(target, "utf8");
const trailerStart = before.indexOf(marker);
const trailer = trailerStart === -1 ? "" : before.slice(trailerStart + marker.length);
if (trailer.includes("declare module '@tanstack/react-start'") && !after.includes("declare module '@tanstack/react-start'")) {
  const cut = after.indexOf(marker);
  if (cut !== -1) {
    after = after.slice(0, cut + marker.length) + trailer;
    fs.writeFileSync(target, after);
  }
}

const same = before === after;
console.log(same ? "route tree unchanged" : `route tree updated (${before.length} -> ${after.length} chars)`);
if (check && !same) {
  fs.writeFileSync(target, before);
  console.log("--check: route tree is stale; restored original");
  process.exit(1);
}
