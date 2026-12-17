/**
 * A cancelled session is hidden from signed-out visitors, so its public share
 * card must not read it either. These three routes read with the service role,
 * so the filter has to be stated in the query itself.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROUTES = [
  "src/routes/api.public.og.session.$sessionId.ts",
  "src/routes/api.public.og.session-slug.$slug.ts",
  "src/routes/api.public.og.join.$slug.ts",
];

describe("public session share cards", () => {
  for (const route of ROUTES) {
    it(`${route} reads only public, non-cancelled sessions`, () => {
      const src = readFileSync(resolve(process.cwd(), route), "utf8");
      const start = src.indexOf('.from("sessions")');
      expect(start).toBeGreaterThan(-1);
      const query = src.slice(start, src.indexOf(".maybeSingle()", start));
      expect(query).toContain('.eq("visibility", "public")');
      expect(query).toContain('.neq("status", "cancelled")');
    });
  }
});
