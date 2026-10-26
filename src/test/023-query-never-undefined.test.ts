import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { actorChangedQueryResult } from "@/lib/session-query-actor";

describe("Spec 023 actor-changed query fallback", () => {
  it("keeps the cached result for the same actor-scoped query", () => {
    const cached = { session: { id: "session-1" } };
    expect(actorChangedQueryResult(cached)).toBe(cached);
  });

  it("returns null when that query has no cached result", () => {
    expect(actorChangedQueryResult(undefined)).toBeNull();
  });

  it("uses the exact query key for the actor-changed fallback", () => {
    const source = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
    expect(source.includes("queryKey: sessionQueryKey")).toBe(true);
    expect(source.includes("return actorChangedQueryResult(")).toBe(true);
    expect(
      source.includes(
        "qc.getQueryData<Awaited<ReturnType<typeof fetchDetail>>>(sessionQueryKey)",
      ),
    ).toBe(true);
    expect(source.includes("if (isActorChangedError(err)) return undefined;")).toBe(false);
  });
});
