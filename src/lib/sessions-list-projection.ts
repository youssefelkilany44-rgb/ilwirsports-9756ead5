/**
 * Session cards/history must never use `sessions.*` with the authenticated
 * Supabase client. Several private columns (QR/payment assets, geofence and
 * private recap/series metadata) intentionally have no SELECT grant.
 *
 * Keep this projection aligned with the card's public/host-safe data needs.
 * Private details belong in individually authorised server functions.
 */
export const SESSION_LIST_COLUMNS =
  "id,host_id,club_id,sport_id,title,description,venue_name,venue_address,lat,lng,start_at,end_at,capacity,fee_cents,currency,visibility,min_skill,status,created_at,updated_at,recurrence_rule,parent_session_id,featured,game_template,min_games_per_team,include_host,gender,play_format,access,photographer,payment_qr_verified,payment_verification_enabled,venue_type,joins_locked,city,venue_id,country_code,is_golden,golden_source,min_confirmed,auto_release_unconfirmed,sport_settings,slug,home_club_id,away_club_id,flex_match_id";

export const SESSION_LIST_WITH_SPORT = `${SESSION_LIST_COLUMNS},sports(name,slug)`;
export const RELATED_SESSION_LIST_SELECT = `session:session_id(${SESSION_LIST_WITH_SPORT})`;
