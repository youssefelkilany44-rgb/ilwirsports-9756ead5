/** The database refuses to cascade away linked fixture data during regeneration. */
export const LINKED_FIXTURE_DATA_ERROR =
  "Existing fixtures contain linked squad, media, match event or MVP records. Review and remove them before regenerating.";
