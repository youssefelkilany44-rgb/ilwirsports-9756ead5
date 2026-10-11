/**
 * Push gate R2 (owner decision 2026-10-11): server-only route files are not
 * client code. Before this, R2 flagged src/routes/api/** (the directory form of
 * the already-exempt src/routes/api.*) and flat server routes such as
 * llms[.]txt.ts, while ~18 live hook routes with the same imports build fine.
 * The exemption must stay narrow: any route with a component is still client code.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { isServerFile, isClientReachable, isServerOnlyRoute } = require(
  path.join(process.cwd(), "scripts/review-diff-paths.cjs"),
) as {
  isServerFile: (f: string) => boolean;
  isClientReachable: (f: string) => boolean;
  isServerOnlyRoute: (f: string, src: string) => boolean;
};

const handlersOnly = `export const Route = createFileRoute("/llms.txt")({
  server: {
    handlers: {
      GET: async () => new Response("ok"),
    },
  },
});`;

const pageWithLoader = `export const Route = createFileRoute("/store")({
  server: { handlers: { GET: async () => new Response("") } },
  component: StorePage,
});`;

describe("R2 path classification", () => {
  it("treats the api/ directory form like the api. dotted form", () => {
    expect(isServerFile("src/routes/api.public.webhooks.hitpay.ts")).toBe(true);
    expect(isServerFile("src/routes/api/public/hooks/publish-due-products.ts")).toBe(true);
    expect(isClientReachable("src/routes/api/public/hooks/publish-due-products.ts")).toBe(false);
  });

  it("exempts a route with server handlers and no component", () => {
    expect(isServerOnlyRoute("src/routes/llms[.]txt.ts", handlersOnly)).toBe(true);
  });

  // NEGATIVE CONTROLS: the exemption must not swallow real client code.
  it("still treats a route with a component as client code", () => {
    expect(isServerOnlyRoute("src/routes/store.tsx", pageWithLoader)).toBe(false);
    expect(isClientReachable("src/routes/store.tsx")).toBe(true);
  });

  it("does not exempt a non-route file that happens to mention handlers", () => {
    expect(isServerOnlyRoute("src/lib/foo.ts", handlersOnly)).toBe(false);
    expect(isClientReachable("src/lib/foo.ts")).toBe(true);
  });

  it("does not exempt look-alike paths outside api/", () => {
    expect(isServerFile("src/routes/apiary.tsx")).toBe(false);
    expect(isClientReachable("src/routes/apiary.tsx")).toBe(true);
  });
});
