import { pathToFileURL } from "node:url";
import path from "node:path";

// This checkout's shared node_modules has runner 2.x at top level while Vitest
// itself is 3.x. Point runner imports to the version nested under Vitest.
export function resolve(specifier, context, nextResolve) {
  if (specifier === "@vitest/runner" || specifier === "@vitest/runner/utils") {
    const file = specifier.endsWith("/utils") ? "utils.js" : "index.js";
    const target = path.join(process.cwd(), "node_modules", "vitest", "node_modules", "@vitest", "runner", "dist", file);
    return nextResolve(pathToFileURL(target).href, context);
  }
  return nextResolve(specifier, context);
}
