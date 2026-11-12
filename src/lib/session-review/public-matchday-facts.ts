/** Public, aggregate-only matchday data shape. No server imports. */
export type PublicMatchdayFacts = {
  host: { name: string; avatar_url: string | null; tier?: "plus" | "pro" | "elite" } | null;
  /** Only public profiles of verified reviewers who explicitly shared this review. */
  public_reviewers: Array<{ name: string; avatar_url: string | null; tier?: "plus" | "pro" | "elite" }>;
  hosted_completed: number | null;
  venue_prior_completed: number | null;
  joined_count: number | null;
  verified_count: number | null;
  capacity: number | null;
  fee_cents: number | null;
  currency: string | null;
  host_instructions: string | null;
};
