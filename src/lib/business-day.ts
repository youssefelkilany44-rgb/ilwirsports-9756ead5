/**
 * Business-day boundary for admin analytics.
 *
 * ILWIR's business timezone is Asia/Kuala_Lumpur (JAKIM zone, quiet-hours
 * default, achievements anchor). Dashboard cards labelled "today" must count
 * the KL calendar day — NOT a rolling 24h window (`Date.now() - 86400000`,
 * which at 00:05 MYT still reports yesterday as "today").
 *
 * MYT is UTC+8 with no DST, so midnight KL is exactly `YYYY-MM-DDT00:00:00+08:00`.
 */
import { localDateInTz } from "@/lib/time-zone";

export const BUSINESS_TIME_ZONE = "Asia/Kuala_Lumpur";
/** Neutral label for the business timezone. Names the zone, never a user's city. */
export const BUSINESS_TIME_ZONE_LABEL = "MYT";
const KL_OFFSET = "+08:00";

/** Start of the KL calendar day containing `now`, as an ISO instant. */
export function businessDayStartIso(now: Date = new Date()): string {
  return `${localDateInTz(now, BUSINESS_TIME_ZONE)}T00:00:00${KL_OFFSET}`;
}
