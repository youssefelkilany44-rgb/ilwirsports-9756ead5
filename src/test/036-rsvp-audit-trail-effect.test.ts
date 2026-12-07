import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Regression (2026-12-07 live repro): RsvpAuditTrail stayed on "Loading
// history…" forever. The fetch effect listed `loading` in its deps, so
// setLoading(true) re-ran the effect, the cleanup flipped `cancelled`, and
// the 200 response was discarded. `loading` must never gate that effect.
const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(
  join(here, "../components/sessions/RsvpAuditTrail.tsx"),
  "utf8",
);

describe("RsvpAuditTrail fetch effect", () => {
  it("does not list `loading` in the fetch effect deps (would discard the response)", () => {
    const effect = source.match(/useEffect\(\(\) => \{[\s\S]*?\}\);/);
    expect(effect).not.toBeNull();
    expect(effect![0]).not.toMatch(/\}, \[[^\]]*\bloading\b[^\]]*\]\)/);
  });
  it("still guards on open and rows and fetches the audit trail", () => {
    expect(source).toContain("if (!open || rows !== null) return;");
    expect(source).toContain("fetcher({ data: { session_id: sessionId } })");
  });
});
