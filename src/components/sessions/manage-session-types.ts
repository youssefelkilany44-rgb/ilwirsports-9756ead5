/**
 * Shared session type used by Manage Session surfaces and the canonical
 * session editor model. Extracted so non-component modules can depend on it
 * without pulling in the sheet's React tree.
 */
export type SessionLite = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  end_at: string | null;
  venue_id?: string | null;
  venue_name: string | null;
  venue_address: string | null;
  venue_city?: string | null;
  venue_type: string;
  lat?: number | null;
  lng?: number | null;
  sport_id?: string | null;
  sport_name?: string | null;
  sport_slug?: string | null;
  capacity: number;
  fee_cents: number;
  currency: string;
  min_skill: string | null;
  joins_locked?: boolean | null;
  status: string;
  /** Current share-link slug (Spec 017 FR-017-70). */
  slug?: string | null;
};
