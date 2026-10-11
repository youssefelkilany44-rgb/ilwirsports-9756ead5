// Path classification for scripts/review-diff.cjs, kept separate so it can be
// unit-tested (src/test/push-gate-r2-server-routes.test.ts).

// src/lib/mcp/** is server-only: its single entry is src/routes/mcp.ts (a server
// route), and existing tools have imported *.server modules since Spec 016.
// src/routes/api/** is the directory form of src/routes/api.* (owner decision
// 2026-10-11): ~18 live hook routes there import client.server and build on Lovable.
const isServerFile = (f) =>
  /\.server\.(t|j)sx?$/.test(f) ||
  f.startsWith("src/routes/api.") ||
  f.startsWith("src/routes/api/") ||
  f.startsWith("src/lib/mcp/") ||
  f === "src/routes/mcp.ts" ||
  f.startsWith("supabase/functions/") ||
  f.startsWith("scripts/");

const isClientReachable = (f) =>
  f.startsWith("src/") && !isServerFile(f) && !f.startsWith("src/test/") && !/\.test\.|\.spec\./.test(f);

// A route file with `server: { handlers }` and no `component` renders nothing in
// the browser (sitemap-*.xml, llms.txt). Its server handlers are stripped from
// the client build, so a server import inside it never reaches the bundle.
// A route WITH a component is still client code and stays under R2.
const isServerOnlyRoute = (f, src) =>
  f.startsWith("src/routes/") &&
  /\bserver\s*:\s*\{\s*handlers\s*:/.test(src) &&
  !/\bcomponent\s*:/.test(src);

module.exports = { isServerFile, isClientReachable, isServerOnlyRoute };
