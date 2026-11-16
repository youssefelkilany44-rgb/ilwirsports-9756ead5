/** Suggestions are personal to the authenticated user, not a global list.
 * This key must change on account switch, and no anonymous identity is valid.
 */
export function peopleSuggestionsQueryKey(uid: string) {
  return ["people-you-might-know", uid] as const;
}
