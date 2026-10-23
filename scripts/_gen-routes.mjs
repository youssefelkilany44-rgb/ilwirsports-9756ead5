// Regenerate src/routeTree.gen.ts so a newly added route file is typed.
// Phase C's vite build regenerates this too; this keeps tsc honest in Phase B.
import { Generator, getConfig } from "@tanstack/router-generator";

const root = process.cwd();
const config = getConfig(
  {
    routesDirectory: "./src/routes",
    generatedRouteTree: "./src/routeTree.gen.ts",
    quoteStyle: "single",
  },
  root,
);

const generator = new Generator({ config, root });
await generator.run();
console.log("routeTree regenerated");
