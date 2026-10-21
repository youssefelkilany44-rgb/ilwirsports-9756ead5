/**
 * 022 / lane SE / T026 — session indexing (FR-059, owner Q2).
 *
 * Before this rule the slug page emitted NO robots meta at all, so every
 * reachable session page was indexable — including past, cancelled and QA
 * fixtures. An open, public, upcoming session is a real event page and should be
 * found; everything else must not be.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync("src/routes/session.$slug.tsx", "utf8");

describe("session slug indexing", () => {
  it("emits a robots meta that depends on the session", () => {
    expect(src).toMatch(/\{ name: "robots", content: indexable \? "index,follow" : "noindex,follow" \}/);
  });

  it("requires open, upcoming and not-a-QA-fixture", () => {
    const rule = src.slice(src.indexOf("const status"), src.indexOf("const scripts"));
    expect(rule).toMatch(/status === "open"/);
    expect(rule).toMatch(/isUpcoming/);
    expect(rule).toMatch(/!isQaFixture/);
    expect(rule).toMatch(/qa\[-_ \]/);
  });

  it("marks up a session as a SportsEvent, not a generic Event", () => {
    expect(src).toContain('"@type": "SportsEvent"');
    expect(src).not.toContain('"@type": "Event"');
  });

  it("never leaks roster or contact data into the structured data", () => {
    const jsonld = src.slice(src.indexOf('"@type": "SportsEvent"'), src.indexOf("url: canonical"));
    expect(jsonld).not.toMatch(/phone|email|players|roster/i);
  });

  it("keeps the canonical self-reference", () => {
    expect(src).toMatch(/links: \[\{ rel: "canonical", href: canonical \}\]/);
  });
});
