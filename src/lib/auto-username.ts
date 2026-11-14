/** Display-only preview of the handle created by the auth trigger.
 * The database remains the authority for collision suffixes and ownership.
 */
export function suggestedAutomaticUsername(fullName: string): string {
  const base = fullName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 16)
    .replace(/_+$/g, "");
  // Do not invent an availability guarantee here: existing accounts may share a name.
  return (base || "player").padEnd(3, "0");
}
