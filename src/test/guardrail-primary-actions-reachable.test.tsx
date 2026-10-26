/**
 * Guardrail: the primary "create session" action is always reachable (incident 2026-10-26).
 *
 * On the empty Sessions tab the create button disappeared. The FAB was rendered as
 * `<SessionsCreateFab hidden={filterSheetOpen || displayList.length === 0} />`, so an empty list
 * hid the only path to hosting. No test asserted "the primary action is reachable".
 *
 * Rule: the `hidden` expression of the create FAB must not depend on the list length. The
 * filter sheet may still hide it. Empty, loading and error states all keep it reachable.
 *
 * This is a source assertion, so it is fast and does not need a DOM. The CREATE-BTN lane
 * is fixing src/routes/_tabs.sessions.tsx. Until that lands this test is EXPECTED RED.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SESSIONS_ROUTE = "src/routes/_tabs.sessions.tsx";
const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/**
 * Pure: the value of `attr={...}` on the first `<component ...>` element in `src`, with balanced
 * braces. Returns null when the element or the attribute is missing.
 */
function jsxAttr(
  src: string,
  component: string,
  attr: string,
): { found: number; expr: string | null } {
  const found = (src.match(new RegExp(`<${component}\\b`, "g")) || []).length;
  const start = src.search(new RegExp(`<${component}\\b`));
  if (start < 0) return { found, expr: null };
  let i = start + component.length + 1;
  // Walk the element's attributes at brace depth 0 until its closing `/>` or `>`.
  while (i < src.length) {
    while (/\s/.test(src[i])) i++;
    if (src.startsWith("/>", i) || src[i] === ">") break;
    const nameMatch = /^[A-Za-z_][\w-]*/.exec(src.slice(i));
    if (!nameMatch) {
      i++;
      continue;
    }
    const name = nameMatch[0];
    i += name.length;
    if (src[i] === "=" && src[i + 1] === "{") {
      i += 2;
      let depth = 1;
      const from = i;
      while (i < src.length && depth > 0) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}") depth--;
        i++;
      }
      if (name === attr) return { found, expr: src.slice(from, i - 1).trim() };
    } else if (src[i] === "=" && (src[i + 1] === '"' || src[i + 1] === "'")) {
      const q = src[i + 1];
      i = src.indexOf(q, i + 2) + 1;
    }
  }
  return { found, expr: null };
}

/** Pure: does a `hidden` expression depend on how many items the list holds? */
const isGatedByListLength = (expr: string) => /displayList|\.length\b/.test(expr);

describe("the primary create-session action is never hidden by list length", () => {
  const src = read(SESSIONS_ROUTE);
  const { found, expr } = jsxAttr(src, "SessionsCreateFab", "hidden");

  it("the create FAB is rendered exactly once on the Sessions tab", () => {
    expect(found).toBe(1);
  });

  it("its hidden expression does not mention displayList or a .length check", () => {
    // An absent `hidden` prop means always visible, which is the goal.
    if (expr === null) return;
    expect(isGatedByListLength(expr), `hidden={${expr}} is gated by list length`).toBe(false);
  });
});

describe("detector negative controls", () => {
  it("catches the 2026-10-26 bug expression", () => {
    expect(isGatedByListLength("filterSheetOpen || displayList.length === 0")).toBe(true);
  });

  it("catches a length gate on any list", () => {
    expect(isGatedByListLength("items.length === 0")).toBe(true);
  });

  it("allows a filter-sheet-only gate", () => {
    expect(isGatedByListLength("filterSheetOpen")).toBe(false);
  });

  it("reads the hidden expression from the element, not from a neighbouring element", () => {
    const fixture = [
      "<Other hidden={displayList.length === 0} />",
      "<SessionsCreateFab hidden={filterSheetOpen} />",
    ].join("\n");
    expect(jsxAttr(fixture, "SessionsCreateFab", "hidden").expr).toBe("filterSheetOpen");
  });
});
