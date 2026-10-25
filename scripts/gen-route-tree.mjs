// Regenerates src/routeTree.gen.ts without a Vite build (owner rule: no local builds).
// Same output the TanStack Start Vite plugin writes, including its Register footer.
// Usage: node scripts/gen-route-tree.mjs   (run after adding/renaming a file in src/routes)
import { Generator, getConfig } from "@tanstack/router-generator";

const root = process.cwd();
const config = getConfig(
  {
    routesDirectory: "./src/routes",
    generatedRouteTree: "./src/routeTree.gen.ts",
    target: "react",
    routeTreeFileFooter: [
      "import type { getRouter } from './router.tsx'",
      "import type { startInstance } from './start.ts'",
      "declare module '@tanstack/react-start' {\n  interface Register {\n    ssr: true\n\n    router: Awaited<ReturnType<typeof getRouter>>\n\n    config: Awaited<ReturnType<typeof startInstance.getOptions>>\n  }\n}",
    ],
  },
  root,
);
await new Generator({ config, root }).run();
console.log("routeTree.gen.ts regenerated");
