/**
 * 026 T038 — Ask-open deep link (MSG-FR-10 / ORL D2).
 *
 * A link that says "open the assistant" has to survive a cold load, not only
 * a navigation from a mounted page. Parsing lives here so the rule is one
 * function with one set of tests, instead of a conditional buried in the pill.
 *
 * Unknown values are treated as absent. A malformed `?chat=` from a stale
 * campaign link must not open a sheet the player did not ask for, and must not
 * throw on a route that everyone can reach.
 */

export type AskDeepLink = {
  /** `?chat=open` — open the sheet on load. */
  open: boolean;
  /** `?setup=assistant` — bring the assistant setup section into view. */
  setup: boolean;
};

/** Parse a `location.search` string (`"?chat=open&setup=assistant"`). */
export function parseAskDeepLink(search: string | null | undefined): AskDeepLink {
  const raw = search ?? "";
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  // Anything that is not explicitly "open" is not an instruction: `closed`, a
  // stale campaign value, or a typo all leave the sheet shut.
  return {
    open: params.get("chat") === "open",
    setup: params.get("setup") === "assistant",
  };
}

/**
 * The route's search shape. Every field is optional so that a plain
 * `<Link to="/ask-ilwir">` stays valid — a `validateSearch` that returns
 * required keys makes the router demand `search` on every link to the page.
 */
export type AskSearch = {
  chat?: "open" | "closed";
  setup?: "assistant";
};

/**
 * The route's `validateSearch`. Lenient by design: an unrecognised value is
 * dropped, never an error, because `/ask-ilwir` is a public marketing page and
 * a broken query string must not replace it with an error screen.
 */
export function validateAskSearch(search: Record<string, unknown>): AskSearch {
  const out: AskSearch = {};
  if (search.chat === "open" || search.chat === "closed") out.chat = search.chat;
  if (search.setup === "assistant") out.setup = "assistant";
  return out;
}
