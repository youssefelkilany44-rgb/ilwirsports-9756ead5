/**
 * Human-readable text for a failed /wishlist/manage link.
 *
 * The route validates its search params with zod, and a ZodError's `message` is
 * the serialized issue array. The error component rendered that message
 * directly, so opening the page without a token printed this to the customer:
 *
 *   Link invalid
 *   [ { "code": "invalid_type", "expected": "string",
 *       "received": "undefined", "path": [ "token" ], "message": "Required" } ]
 *
 * Raw framework errors are never shown to a visitor here: this route is reached
 * from an email link by people who are not signed in, and the error text can
 * carry validation internals or, for a loader failure, database detail. Map to
 * fixed copy instead of echoing.
 */
export function wishlistLinkErrorMessage(error: unknown): string {
  const raw = (error instanceof Error ? error.message : String(error ?? "")).trim();

  // A serialized zod issue array, or any zod error mentioning the token param.
  const looksSerialized = raw.startsWith("[") || raw.startsWith("{");
  if (looksSerialized || /\btoken\b/i.test(raw)) {
    return "This link is missing its access token, or the token is malformed. Please open the most recent alert email from your wishlist and use the link there.";
  }

  return "We could not open this link. Please open the most recent alert email from your wishlist and try again.";
}
