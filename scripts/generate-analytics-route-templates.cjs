/* Generate data only; do not import the application route tree into analytics. */
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const source = fs.readFileSync(path.join(root,"src/routeTree.gen.ts"),"utf8");
const section = source.match(/export interface FileRoutesByFullPath \{([\s\S]*?)\n\}/)?.[1];
if (!section) throw new Error("Route full-path inventory was not found; no output changed.");
const routes = [...new Set([...section.matchAll(/^\s*'([^']+)':/gm)].map((match) => match[1]))].sort();
if (routes.length < 100) throw new Error("Route inventory is unexpectedly incomplete; no output changed.");
const output = "/** Generated route templates, never runtime route modules. Refresh with node scripts/generate-analytics-route-templates.cjs. Unknown paths are discarded. */\n"+
  "export const ANALYTICS_ROUTE_TEMPLATES: readonly string[] = "+JSON.stringify(routes,null,2)+";\n";
fs.writeFileSync(path.join(root,"src/lib/analytics-route-templates.ts"),output);
console.log(`Recorded ${routes.length} route templates (data only).`);
